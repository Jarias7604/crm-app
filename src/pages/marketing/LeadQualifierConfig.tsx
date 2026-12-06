import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
    AlertTriangle,
    ArrowLeft,
    Bell,
    Calendar,
    Check,
    ChevronDown,
    ChevronRight,
    Clock,
    ExternalLink,
    FileSpreadsheet,
    Loader2,
    MessageSquare,
    Minus,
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
import { InfoHint } from '../../components/InfoHint';
import { WhatsAppAntiBanQuotaBanner } from '../../components/support/WhatsAppAntiBanQuotaBanner';
import { supabase } from '../../services/supabase';
import type { ReactivationQuotaStatus } from '../../utils/whatsappReactivationSafety';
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
    formatBusinessHoursRange,
    normalizeFollowupDelays,
    renderFirstTouchMessage,
} from '../../utils/leadQualifierDefaults';

type ConfigTab = 'overview' | 'followups' | 'messages' | 'routing' | 'sessions';
type MessagesSubTab = 'prompts' | 'handoff' | 'playbooks';

function ToggleSwitch({
    checked,
    onChange,
    label,
}: {
    checked: boolean;
    onChange: (next: boolean) => void;
    label?: string;
}) {
    return (
        <button
            type="button"
            role="switch"
            aria-checked={checked}
            aria-label={label}
            onClick={() => onChange(!checked)}
            className={`relative inline-flex h-5 w-9 shrink-0 cursor-pointer items-center rounded-full transition-colors ${
                checked ? 'bg-[#0176D3]' : 'bg-slate-200'
            }`}
        >
            <span
                className={`inline-block h-4 w-4 transform rounded-full bg-white shadow-xs transition-transform ${
                    checked ? 'translate-x-4' : 'translate-x-0.5'
                }`}
            />
        </button>
    );
}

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
    draft_pending: { label: 'Borrador', cls: 'bg-amber-50 text-amber-700 border-amber-200' },
    active: { label: 'Activo', cls: 'bg-[#EEF5FC] text-[#0176D3] border-[#C6DEF7]' },
    paused: { label: 'Pausado', cls: 'bg-slate-100 text-slate-600 border-slate-200' },
    handed_off: { label: 'En asesor', cls: 'bg-rose-50 text-rose-700 border-rose-200' },
    demo_booked: { label: 'Demo agendada', cls: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
    human_takeover: { label: 'Equipo en chat', cls: 'bg-sky-50 text-sky-700 border-sky-200' },
    closed: { label: 'Cerrada', cls: 'bg-slate-100 text-slate-500 border-slate-200' },
    closed_discarded: { label: 'Descartada', cls: 'bg-rose-50 text-rose-600 border-rose-200' },
    max_turns: { label: 'En asesor', cls: 'bg-orange-50 text-orange-700 border-orange-200' },
};

export default function LeadQualifierConfig() {
    const { profile, simulatedCompanyId } = useAuth();
    const companyId = simulatedCompanyId || profile?.company_id || '';

    const [activeTab, setActiveTab] = useState<ConfigTab>('overview');
    const [messagesSubTab, setMessagesSubTab] = useState<MessagesSubTab>('prompts');
    const [showAdvancedSchedule, setShowAdvancedSchedule] = useState(false);
    const [loading, setLoading] = useState(true);
    const [saving, setSaving] = useState(false);

    const [antiBanQuota, setAntiBanQuota] = useState<ReactivationQuotaStatus | null>(null);
    const [antiBanLoading, setAntiBanLoading] = useState(false);
    const [antiBanError, setAntiBanError] = useState<string | null>(null);

    const loadAntiBanQuota = useCallback(async () => {
        setAntiBanLoading(true);
        setAntiBanError(null);
        try {
            const { data, error } = await supabase.functions.invoke('evolution-whatsapp-webhook', {
                body: { action: 'reactivation_quota_status' },
            });
            if (error || !data?.ok || !data?.quota) {
                throw new Error(error?.message || data?.error || 'Sin respuesta del Semáforo Anti-Ban');
            }
            setAntiBanQuota(data.quota as ReactivationQuotaStatus);
        } catch (err: any) {
            setAntiBanError(String(err?.message || 'Error consultando cupo'));
        } finally {
            setAntiBanLoading(false);
        }
    }, []);

    useEffect(() => {
        loadAntiBanQuota();
    }, [loadAntiBanQuota]);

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
    const [quickPhone, setQuickPhone] = useState<string>('');
    const [editingPhone, setEditingPhone] = useState(false);
    const [savingPhone, setSavingPhone] = useState(false);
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
                    ? `Configuración guardada (${saved.mode === 'draft' ? 'Borrador' : 'Automático'})`
                    : 'Configuración guardada (Pausado)',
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
            toast.success(nextStatus === 'paused' ? 'Seguimiento pausado' : 'Seguimiento reactivado');
        } catch (err: any) {
            toast.error(err?.message || 'No se pudo actualizar estado');
        }
    };

    const selectedTestAdvisor = useMemo(
        () => team.find((m) => m.id === testAdvisorId) || null,
        [team, testAdvisorId],
    );

    const handleSaveQuickPhone = async () => {
        if (!selectedTestAdvisor) return;
        setSavingPhone(true);
        try {
            const savedPhone = await leadQualifierService.updateMemberPhone(selectedTestAdvisor.id, quickPhone);
            setTeam((prev) =>
                prev.map((m) => (m.id === selectedTestAdvisor.id ? { ...m, phone: savedPhone } : m)),
            );
            setQuickPhone('');
            setEditingPhone(false);
            toast.success('WhatsApp guardado. Ya puedes enviar la alerta de prueba.');
        } catch (err: any) {
            toast.error(err?.message || 'No se pudo guardar el teléfono');
        } finally {
            setSavingPhone(false);
        }
    };

    const handleClearQuickPhone = async () => {
        if (!selectedTestAdvisor) return;
        setSavingPhone(true);
        try {
            await leadQualifierService.updateMemberPhone(selectedTestAdvisor.id, null);
            setTeam((prev) =>
                prev.map((m) => (m.id === selectedTestAdvisor.id ? { ...m, phone: null } : m)),
            );
            setQuickPhone('');
            setEditingPhone(false);
            toast.success('Número removido de este asesor');
        } catch (err: any) {
            toast.error(err?.message || 'No se pudo quitar el teléfono');
        } finally {
            setSavingPhone(false);
        }
    };

    const handleSendTestAdvisorAlert = async () => {
        if (!companyId || !testAdvisorId) {
            toast.error('Selecciona un asesor primero');
            return;
        }
        if (!selectedTestAdvisor?.phone) {
            toast.error('Agrega primero el WhatsApp de este asesor abajo para enviarle la alerta de prueba');
            return;
        }
        setSendingTestWa(true);
        try {
            const res = await leadQualifierService.sendTestAdvisorAlert(companyId, testAdvisorId);
            toast.success(`Alerta enviada a ${res.to_name || 'asesor'} (${res.to_phone})`);
        } catch (err: any) {
            toast.error(err?.message || 'Error enviando prueba');
        } finally {
            setSendingTestWa(false);
        }
    };

    const handleRunSlaCheck = async () => {
        if (!companyId) return;
        setRunningSla(true);
        try {
            const res = await leadQualifierService.checkSlaEscalations(companyId);
            toast.success(`SLA revisado: ${res.checked || 0} evaluadas, ${res.escalated || 0} escaladas`);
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
            toast.error(err?.message || 'Error al simular');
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
            assistantName: config.assistant_name,
            assistantRoleTitle: config.assistant_role_title,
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
                toast.success(`${res.due} lead(s) en silencio listos para seguimiento.`);
            } else {
                toast.success(`Enviados: ${res.sent} · Escalados: ${res.escalated}`);
                await loadAll();
            }
        } catch (err: any) {
            toast.error(err?.message || 'Error al ejecutar barrido');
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
                toast.error('Ninguno de los leads seleccionados pudo activarse.');
            } else if (res.mode === 'auto') {
                toast.success(`Atención activada para ${res.enrolled_count} lead(s)`);
            } else {
                toast.success(`${res.enrolled_count} borrador(es) listos para aprobación`);
            }
        } catch (err: any) {
            toast.error(err?.message || 'Error al activar leads');
        } finally {
            setEnrollingBatch(false);
        }
    };

    const delaysList = useMemo(
        () =>
            config
                ? normalizeFollowupDelays(config.followup_delays_hours, config.followup_max_attempts)
                : [3, 24, 48],
        [config],
    );

    if (loading || !config) {
        return (
            <div className="p-8 flex items-center justify-center min-h-[420px]">
                <div className="flex items-center gap-3 text-slate-500 text-sm font-medium">
                    <Loader2 className="w-5 h-5 animate-spin text-[#0176D3]" />
                    <span>Cargando…</span>
                </div>
            </div>
        );
    }

    const tabs: Array<{
        id: ConfigTab;
        label: string;
        warnDot?: boolean;
        badge?: number;
    }> = [
        { id: 'overview', label: 'Resumen' },
        { id: 'followups', label: 'Seguimiento' },
        { id: 'messages', label: 'Mensajes' },
        { id: 'routing', label: 'Equipo', warnDot: rules.length === 0 },
        { id: 'sessions', label: 'Cola', badge: pendingDraftsCount > 0 ? pendingDraftsCount : undefined },
    ];

    const openScheduleEditor = () => {
        setActiveTab('overview');
        setShowAdvancedSchedule(true);
    };

    const flowSteps = [
        {
            id: 'overview' as ConfigTab,
            title: 'Motor y horario',
            detail: config.is_enabled
                ? `${config.mode === 'auto' ? 'Automático 24/7' : 'Borrador'} · ${formatBusinessHoursRange(config.business_hours)}`
                : 'Pausado',
            status: config.is_enabled ? ('ok' as const) : ('warn' as const),
        },
        {
            id: 'followups' as ConfigTab,
            title: 'Seguimiento automático',
            detail: config.followup_enabled ? `Activo · ${delaysList.join('h · ')}h` : 'Pausado',
            status: config.followup_enabled ? ('ok' as const) : ('muted' as const),
        },
        {
            id: 'routing' as ConfigTab,
            title: 'Equipo y calendario',
            detail: rules.length > 0 ? `${rules.length} regla(s) activa(s)` : 'Falta asignar asesor responsable',
            status: rules.length > 0 ? ('ok' as const) : ('warn' as const),
        },
        {
            id: 'sessions' as ConfigTab,
            title: 'Cola y simulador',
            detail: `${pendingSheetLeads.length} en cola · ${sessions.length} chats`,
            status: pendingDraftsCount > 0 ? ('warn' as const) : ('ok' as const),
        },
    ];

    return (
        <div className="px-4 sm:px-7 py-5 max-w-6xl mx-auto space-y-5">
            {/* Minimalist Executive Header */}
            <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
                <div className="space-y-1">
                    <Link
                        to="/leads"
                        className="inline-flex items-center gap-1 text-xs font-medium text-slate-500 hover:text-[#0176D3] transition"
                    >
                        <ArrowLeft className="w-3.5 h-3.5" /> Prospectos
                    </Link>
                    <h1 className="text-[24px] font-bold tracking-tight text-slate-900">
                        Calificador comercial
                    </h1>
                </div>

                <div className="flex flex-wrap items-center gap-2.5">
                    <button
                        type="button"
                        onClick={() => setConfig({ ...config, is_enabled: !config.is_enabled })}
                        className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-medium text-slate-800 transition"
                    >
                        <span
                            className={`w-2 h-2 rounded-full ${
                                config.is_enabled ? 'bg-emerald-500' : 'bg-slate-400'
                            }`}
                        />
                        {config.is_enabled ? 'Activo' : 'Pausado'}
                    </button>

                    <Link
                        to="/support/chat"
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-medium text-slate-700 transition"
                    >
                        <MessageSquare className="w-3.5 h-3.5 text-slate-500" />
                        Chats
                    </Link>

                    <Button
                        type="button"
                        onClick={handleSaveConfig}
                        disabled={saving}
                        className="bg-[#032D60] hover:bg-[#022249] text-white text-xs font-semibold px-4 h-9 rounded-xl shadow-xs"
                    >
                        {saving ? (
                            <Loader2 className="w-3.5 h-3.5 mr-1.5 animate-spin" />
                        ) : (
                            <Save className="w-3.5 h-3.5 mr-1.5" />
                        )}
                        Guardar
                    </Button>
                </div>
            </div>

            {/* Crisp 1-Word Underline Tabs */}
            <div className="border-b border-slate-200/80 flex items-center gap-7">
                {tabs.map((tab) => {
                    const active = activeTab === tab.id;
                    return (
                        <button
                            key={tab.id}
                            type="button"
                            onClick={() => setActiveTab(tab.id)}
                            className={`pb-3 text-sm whitespace-nowrap border-b-2 transition inline-flex items-center gap-1.5 ${
                                active
                                    ? 'border-[#0176D3] text-[#032D60] font-semibold'
                                    : 'border-transparent text-slate-500 hover:text-[#032D60] font-medium'
                            }`}
                        >
                            <span>{tab.label}</span>
                            {tab.warnDot && <span className="w-1.5 h-1.5 rounded-full bg-amber-500" />}
                            {tab.badge !== undefined && (
                                <span className="px-1.5 py-0.5 rounded-full bg-slate-100 text-slate-700 text-[11px] font-semibold">
                                    {tab.badge}
                                </span>
                            )}
                        </button>
                    );
                })}
            </div>

            {/* Unified Minimalist Hero Metrics */}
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

            {/* Shared Live WhatsApp Anti-Ban Budget Monitor (+503 7971-8911) */}
            <WhatsAppAntiBanQuotaBanner
                mode="ai_monitor"
                quota={antiBanQuota}
                loading={antiBanLoading}
                error={antiBanError}
                onRefresh={loadAntiBanQuota}
            />

            {/* TAB 1: RESUMEN (minimalist, above-the-fold) */}
            {activeTab === 'overview' && (
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
                    {/* Left: Control rápido */}
                    <div className="lg:col-span-7 bg-white border border-slate-200/75 rounded-2xl divide-y divide-slate-100">
                        <div className="px-6 py-4">
                            <h2 className="text-sm font-semibold text-slate-900">Control rápido</h2>
                        </div>

                        <div className="px-6 py-4 flex flex-wrap items-center justify-between gap-3">
                            <div>
                                <p className="text-xs font-semibold text-slate-900">Modo de respuesta</p>
                                <p className="text-[11px] text-slate-500 mt-0.5">
                                    Envío inmediato al ingresar o borrador para aprobación.
                                </p>
                            </div>
                            <div className="inline-flex rounded-xl border border-slate-200 bg-slate-50 p-0.5 text-xs">
                                <button
                                    type="button"
                                    onClick={() => setConfig({ ...config, mode: 'auto' })}
                                    className={`px-3 py-1.5 rounded-lg font-medium transition ${
                                        config.mode === 'auto'
                                            ? 'bg-white text-[#0176D3] shadow-xs font-semibold'
                                            : 'text-slate-500 hover:text-slate-800'
                                    }`}
                                >
                                    Automático
                                </button>
                                <button
                                    type="button"
                                    onClick={() => setConfig({ ...config, mode: 'draft' })}
                                    className={`px-3 py-1.5 rounded-lg font-medium transition ${
                                        config.mode === 'draft'
                                            ? 'bg-white text-slate-900 shadow-xs font-semibold'
                                            : 'text-slate-500 hover:text-slate-800'
                                    }`}
                                >
                                    Borrador
                                </button>
                            </div>
                        </div>

                        <div className="px-6 py-4 flex items-center justify-between gap-4">
                            <div>
                                <p className="text-xs font-semibold text-slate-900">Atención nocturna 24/7</p>
                                <p className="text-[11px] text-slate-500 mt-0.5">
                                    Responde de noche; agenda demos solo en horario laboral.
                                </p>
                            </div>
                            <ToggleSwitch
                                checked={config.response_24_7}
                                onChange={(val) => setConfig({ ...config, response_24_7: val })}
                                label="Atención nocturna 24/7"
                            />
                        </div>

                        <div className="px-6 py-4 flex items-center justify-between gap-4">
                            <div>
                                <div className="flex items-center gap-2">
                                    <p className="text-xs font-semibold text-slate-900">Seguimiento anti-silencio</p>
                                    <button
                                        type="button"
                                        onClick={() => setActiveTab('followups')}
                                        className="text-[11px] font-medium text-[#0176D3] hover:underline"
                                    >
                                        Configurar ›
                                    </button>
                                </div>
                                <p className="text-[11px] text-slate-500 mt-0.5">
                                    Retoma chats sin respuesta cada {delaysList.join('h · ')}h en jornada laboral.
                                </p>
                            </div>
                            <ToggleSwitch
                                checked={config.followup_enabled}
                                onChange={(val) => setConfig({ ...config, followup_enabled: val })}
                                label="Seguimiento anti-silencio"
                            />
                        </div>

                        {/* Progressive Disclosure Accordion */}
                        <div>
                            <button
                                type="button"
                                onClick={() => setShowAdvancedSchedule((prev) => !prev)}
                                className="w-full px-6 py-4 flex items-center justify-between gap-3 text-left hover:bg-slate-50/70 transition rounded-b-2xl"
                            >
                                <div>
                                    <p className="text-xs font-semibold text-slate-900">
                                        Horario, citas y presupuesto
                                    </p>
                                    <p className="text-[11px] text-slate-500 mt-0.5">
                                        L–V {formatBusinessHoursRange(config.business_hours, true)} ·{' '}
                                        {config.demo_duration_minutes} min · Tope ${config.ai_monthly_budget_usd}/mes
                                    </p>
                                </div>
                                <ChevronDown
                                    className={`w-4 h-4 text-slate-400 transition-transform ${
                                        showAdvancedSchedule ? 'rotate-180' : ''
                                    }`}
                                />
                            </button>

                            {showAdvancedSchedule && (
                                <div className="px-6 pb-6 pt-2 space-y-4 border-t border-slate-100">
                                    <div className="flex items-center justify-between">
                                        <span className="text-xs font-medium text-slate-600">Horario de demos</span>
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
                                                className="accent-[#0176D3]"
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
                                                        business_hours: {
                                                            ...config.business_hours,
                                                            start: e.target.value,
                                                        },
                                                    })
                                                }
                                                className="w-full px-2.5 py-1.5 rounded-xl border border-slate-200 text-xs font-medium text-slate-800"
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
                                                className="w-full px-2.5 py-1.5 rounded-xl border border-slate-200 text-xs font-medium text-slate-800"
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
                                                        business_hours: {
                                                            ...config.business_hours,
                                                            sat_start: e.target.value,
                                                        },
                                                    })
                                                }
                                                className="w-full px-2.5 py-1.5 rounded-xl border border-slate-200 text-xs font-medium text-slate-800"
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
                                                        business_hours: {
                                                            ...config.business_hours,
                                                            sat_end: e.target.value,
                                                        },
                                                    })
                                                }
                                                className="w-full px-2.5 py-1.5 rounded-xl border border-slate-200 text-xs font-medium text-slate-800"
                                            />
                                        </div>
                                    </div>

                                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                                        <div>
                                            <label className="block text-[11px] text-slate-500 mb-1">
                                                Duración demo (min)
                                            </label>
                                            <input
                                                type="number"
                                                min={15}
                                                max={120}
                                                value={config.demo_duration_minutes}
                                                onChange={(e) =>
                                                    setConfig({
                                                        ...config,
                                                        demo_duration_minutes: Number(e.target.value) || 30,
                                                    })
                                                }
                                                className="w-full px-3 py-1.5 rounded-xl border border-slate-200 text-xs font-medium text-slate-800"
                                            />
                                        </div>
                                        <div>
                                            <label className="block text-[11px] text-slate-500 mb-1">
                                                Margen citas (min)
                                            </label>
                                            <input
                                                type="number"
                                                min={0}
                                                max={60}
                                                value={config.demo_buffer_minutes}
                                                onChange={(e) =>
                                                    setConfig({
                                                        ...config,
                                                        demo_buffer_minutes: Number(e.target.value) || 15,
                                                    })
                                                }
                                                className="w-full px-3 py-1.5 rounded-xl border border-slate-200 text-xs font-medium text-slate-800"
                                            />
                                        </div>
                                        <div>
                                            <label className="block text-[11px] text-slate-500 mb-1">
                                                Tope mensual (USD)
                                            </label>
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
                                                className="w-full px-3 py-1.5 rounded-xl border border-slate-200 text-xs font-medium text-slate-800"
                                            />
                                        </div>
                                    </div>

                                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                        <div>
                                            <label className="block text-[11px] text-slate-500 mb-1">
                                                Máx. turnos automáticos
                                            </label>
                                            <input
                                                type="number"
                                                min={2}
                                                max={20}
                                                value={config.max_ai_turns}
                                                onChange={(e) =>
                                                    setConfig({ ...config, max_ai_turns: Number(e.target.value) || 6 })
                                                }
                                                className="w-full px-3 py-1.5 rounded-xl border border-slate-200 text-xs font-medium text-slate-800"
                                            />
                                        </div>
                                        <div>
                                            <label className="block text-[11px] text-slate-500 mb-1">Zona horaria</label>
                                            <input
                                                type="text"
                                                value={config.timezone}
                                                onChange={(e) => setConfig({ ...config, timezone: e.target.value })}
                                                className="w-full px-3 py-1.5 rounded-xl border border-slate-200 text-xs font-medium text-slate-800"
                                            />
                                        </div>
                                    </div>

                                    <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                                        <div className="flex flex-wrap gap-1.5">
                                            {[
                                                { key: 'google_sheets', label: 'Google Sheets' },
                                                { key: 'facebook_ads', label: 'Meta Ads' },
                                                { key: 'all', label: 'Todos' },
                                            ].map((item) => {
                                                const checked = config.allowed_sources.includes(item.key);
                                                return (
                                                    <button
                                                        key={item.key}
                                                        type="button"
                                                        onClick={() => handleToggleSource(item.key)}
                                                        className={`px-2.5 py-1 rounded-lg border text-[11px] font-medium inline-flex items-center gap-1 transition ${
                                                            checked
                                                                ? 'bg-[#EEF5FC] border-[#C6DEF7] text-[#0176D3]'
                                                                : 'bg-white border-slate-200 text-slate-500'
                                                        }`}
                                                    >
                                                        <Check className={`w-3 h-3 ${checked ? 'opacity-100' : 'opacity-20'}`} />
                                                        {item.label}
                                                    </button>
                                                );
                                            })}
                                        </div>

                                        <button
                                            type="button"
                                            onClick={() => setConfig(buildDefaultQualifierConfig(companyId))}
                                            className="text-[11px] text-slate-400 hover:text-slate-700 underline"
                                        >
                                            Restaurar sugeridos
                                        </button>
                                    </div>
                                </div>
                            )}
                        </div>
                    </div>

                    {/* Right: Estado del flujo (4 pasos conectados) */}
                    <div className="lg:col-span-5 bg-white border border-slate-200/75 rounded-2xl p-6 space-y-4">
                        <h2 className="text-sm font-semibold text-slate-900">Estado del flujo</h2>

                        <div className="relative space-y-1">
                            {flowSteps.map((step, idx) => {
                                const isLast = idx === flowSteps.length - 1;
                                const dotCls =
                                    step.status === 'ok'
                                        ? 'bg-emerald-500 border-emerald-500'
                                        : step.status === 'warn'
                                        ? 'bg-amber-500 border-amber-500'
                                        : 'bg-slate-300 border-slate-300';
                                return (
                                    <button
                                        key={step.id}
                                        type="button"
                                        onClick={() =>
                                            step.id === 'overview'
                                                ? openScheduleEditor()
                                                : setActiveTab(step.id)
                                        }
                                        className={`w-full text-left group relative flex items-center justify-between gap-3 px-2.5 py-2.5 rounded-xl transition ${
                                            step.status === 'warn'
                                                ? 'bg-[#F5F8FD] hover:bg-[#EBF1FB]'
                                                : 'hover:bg-slate-50'
                                        }`}
                                    >
                                        {!isLast && (
                                            <span
                                                className="absolute left-[14px] top-7 bottom-[-12px] w-px bg-slate-200/80"
                                                aria-hidden="true"
                                            />
                                        )}
                                        <div className="flex items-center gap-3 min-w-0">
                                            <span
                                                className={`w-2.5 h-2.5 rounded-full border shrink-0 relative z-10 ${dotCls}`}
                                            />
                                            <div className="min-w-0">
                                                <p className="text-xs font-semibold text-slate-900 group-hover:text-[#0176D3] transition">
                                                    {step.title}
                                                </p>
                                                <p className="text-[11px] text-slate-500 truncate">{step.detail}</p>
                                            </div>
                                        </div>
                                        <ChevronRight className="w-4 h-4 text-slate-300 group-hover:text-[#0176D3] shrink-0 transition" />
                                    </button>
                                );
                            })}
                        </div>

                        <div className="pt-4 border-t border-slate-100 grid grid-cols-2 gap-4">
                            <div>
                                <div className="inline-flex items-center gap-1">
                                    <p className="text-[11px] text-slate-500">Escalados</p>
                                    <InfoHint
                                        align="right"
                                        text="Prospectos que no respondieron tras agotar todos los toques automáticos y fueron avisados al asesor para llamada directa."
                                    />
                                </div>
                                <p className="text-lg font-bold text-slate-900 tabular-nums mt-0.5">
                                    {followupStats.exhausted}
                                </p>
                            </div>
                            <div className="border-l border-slate-100 pl-4">
                                <div className="inline-flex items-center gap-1">
                                    <p className="text-[11px] text-slate-500">Presupuesto</p>
                                    <InfoHint
                                        align="right"
                                        text="Tope máximo mensual en USD que permites gastar en OpenAI antes de pausar el seguimiento automático."
                                    />
                                </div>
                                <p className="text-lg font-bold text-slate-900 tabular-nums mt-0.5">
                                    ${config.ai_monthly_budget_usd}/mes
                                </p>
                            </div>
                        </div>
                    </div>
                </div>
            )}

            {/* TAB 2: SEGUIMIENTO */}
            {activeTab === 'followups' && (
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
                    <div className="lg:col-span-7 bg-white border border-slate-200/75 rounded-2xl divide-y divide-slate-100">
                        <div className="p-6 space-y-4">
                            <div className="flex items-center justify-between gap-3">
                                <div>
                                    <h2 className="text-sm font-semibold text-slate-900">Seguimiento automático</h2>
                                    <p className="text-xs text-slate-500 mt-0.5">
                                        Revisa chats en silencio cada 15 min para agendar demo o confirmar inicio.
                                    </p>
                                </div>
                                <ToggleSwitch
                                    checked={config.followup_enabled}
                                    onChange={(val) => setConfig({ ...config, followup_enabled: val })}
                                    label="Seguimiento automático"
                                />
                            </div>

                            <div className="space-y-3 pt-1">
                                <div className="flex items-center justify-between gap-4">
                                    <div className="flex flex-wrap items-center gap-1.5 text-xs text-slate-700">
                                        <span>
                                            Solo en horario laboral ({formatBusinessHoursRange(config.business_hours, true)})
                                        </span>
                                        <button
                                            type="button"
                                            onClick={openScheduleEditor}
                                            className="text-[11px] font-medium text-[#0176D3] hover:underline"
                                        >
                                            Cambiar
                                        </button>
                                    </div>
                                    <ToggleSwitch
                                        checked={config.followup_only_business_hours}
                                        onChange={(val) =>
                                            setConfig({ ...config, followup_only_business_hours: val })
                                        }
                                        label="Solo horario laboral"
                                    />
                                </div>
                                <div className="flex items-center justify-between gap-4">
                                    <span className="text-xs text-slate-700">
                                        Alertar al asesor al agotar los toques
                                    </span>
                                    <ToggleSwitch
                                        checked={config.followup_escalate_on_exhausted}
                                        onChange={(val) =>
                                            setConfig({ ...config, followup_escalate_on_exhausted: val })
                                        }
                                        label="Alertar asesor al agotar"
                                    />
                                </div>
                                <div className="flex items-center justify-between gap-4">
                                    <div className="flex flex-wrap items-center gap-1.5 text-xs text-slate-700">
                                        <span>
                                            Detener si alcanza tope mensual (${config.ai_monthly_budget_usd} USD)
                                        </span>
                                        <button
                                            type="button"
                                            onClick={openScheduleEditor}
                                            className="text-[11px] font-medium text-[#0176D3] hover:underline"
                                        >
                                            Cambiar
                                        </button>
                                    </div>
                                    <ToggleSwitch
                                        checked={config.followup_enforce_budget}
                                        onChange={(val) => setConfig({ ...config, followup_enforce_budget: val })}
                                        label="Respetar tope mensual"
                                    />
                                </div>
                            </div>
                        </div>

                        <div className="p-6 space-y-3">
                            <div className="flex items-center justify-between gap-2">
                                <div className="inline-flex items-center gap-1">
                                    <span className="text-xs font-semibold text-slate-900">Cadencia de toques</span>
                                    <InfoHint
                                        align="left"
                                        text="Cuántos recordatorios envía la IA si el prospecto deja en visto y cuántas horas espera entre cada intento."
                                    />
                                </div>
                                <div className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 px-1.5 py-1 text-xs">
                                    <button
                                        type="button"
                                        onClick={() => {
                                            const nextMax = Math.max(1, config.followup_max_attempts - 1);
                                            setConfig({
                                                ...config,
                                                followup_max_attempts: nextMax,
                                                followup_delays_hours: normalizeFollowupDelays(
                                                    config.followup_delays_hours,
                                                    nextMax,
                                                ),
                                            });
                                        }}
                                        className="p-0.5 rounded hover:bg-slate-100 text-slate-600"
                                        aria-label="Reducir toques"
                                    >
                                        <Minus className="w-3.5 h-3.5" />
                                    </button>
                                    <span className="px-1.5 font-semibold text-slate-900 tabular-nums">
                                        {config.followup_max_attempts} toques
                                    </span>
                                    <button
                                        type="button"
                                        onClick={() => {
                                            const nextMax = Math.min(6, config.followup_max_attempts + 1);
                                            setConfig({
                                                ...config,
                                                followup_max_attempts: nextMax,
                                                followup_delays_hours: normalizeFollowupDelays(
                                                    config.followup_delays_hours,
                                                    nextMax,
                                                ),
                                            });
                                        }}
                                        className="p-0.5 rounded hover:bg-slate-100 text-slate-600"
                                        aria-label="Aumentar toques"
                                    >
                                        <Plus className="w-3.5 h-3.5" />
                                    </button>
                                </div>
                            </div>

                            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                                {delaysList.map((hrs, idx) => (
                                    <div key={idx} className="p-3 rounded-xl bg-slate-50/80 border border-slate-200/75">
                                        <label className="block text-[11px] text-slate-500 mb-1">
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
                                    </div>
                                ))}
                            </div>
                        </div>

                        <div className="p-6 space-y-2.5">
                            <div className="flex items-center justify-between gap-2">
                                <div className="inline-flex items-center gap-1">
                                    <span className="text-xs font-semibold text-slate-900">Instrucciones de seguimiento</span>
                                    <InfoHint
                                        align="left"
                                        text="Reglas en lenguaje normal que sigue la IA al redactar mensajes de rescate para lograr que agenden demo o confirmen inicio."
                                    />
                                </div>
                                <button
                                    type="button"
                                    onClick={() => setConfig({ ...config, followup_prompt: DEFAULT_FOLLOWUP_PROMPT })}
                                    className="text-xs font-medium text-[#0176D3] hover:underline"
                                >
                                    Restaurar
                                </button>
                            </div>
                            <textarea
                                rows={6}
                                value={config.followup_prompt}
                                onChange={(e) => setConfig({ ...config, followup_prompt: e.target.value })}
                                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-xs text-slate-800 leading-relaxed focus:ring-2 focus:ring-[#0176D3]/15 focus:border-[#0176D3] outline-none"
                            />
                        </div>
                    </div>

                    {/* Right: Probar + Barrido */}
                    <div className="lg:col-span-5 bg-white border border-slate-200/75 rounded-2xl divide-y divide-slate-100">
                        <div className="p-6 space-y-3.5">
                            <div className="inline-flex items-center gap-1">
                                <h2 className="text-sm font-semibold text-slate-900">Probar mensaje</h2>
                                <InfoHint
                                    align="right"
                                    text="Genera un borrador de prueba usando tu configuración actual y muestra el costo exacto en OpenAI. No envía ningún WhatsApp real."
                                />
                            </div>

                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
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
                                    <option value="offer_slots">Vio horarios de demo</option>
                                    <option value="first_touch_sent">Primer saludo sin respuesta</option>
                                </select>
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

                            <Button
                                type="button"
                                onClick={handleSimulateFollowup}
                                disabled={fuSimLoading}
                                className="w-full bg-[#0176D3] hover:bg-[#0160AC] text-white text-xs font-semibold h-9 rounded-xl"
                            >
                                {fuSimLoading ? (
                                    <Loader2 className="w-4 h-4 mr-1.5 animate-spin" />
                                ) : (
                                    <Sparkles className="w-4 h-4 mr-1.5" />
                                )}
                                Simular mensaje
                            </Button>

                            {fuSimResult && (
                                <div className="space-y-2">
                                    <div className="p-3.5 rounded-xl bg-[#F5F8FD] border border-[#C6DEF7]/80 text-xs text-slate-900 whitespace-pre-wrap leading-relaxed">
                                        {fuSimResult.reply}
                                    </div>
                                    <div className="flex items-center justify-between text-[11px] text-slate-500">
                                        <span>
                                            Costo: <strong className="text-slate-800">${fuSimResult.estimated_cost_usd.toFixed(5)} USD</strong> ({fuSimResult.tokens} tok)
                                        </span>
                                        <span>
                                            {fuSimResult.offers_slots
                                                ? `${fuSimResult.offered_slots.length} horarios reales`
                                                : 'Conversacional'}
                                        </span>
                                    </div>
                                </div>
                            )}
                        </div>

                        <div className="p-6 space-y-3">
                            <div className="inline-flex items-center gap-1">
                                <h3 className="text-xs font-semibold text-slate-900">Barrido manual</h3>
                                <InfoHint
                                    align="right"
                                    text="Revisa ahora mismo qué chats llevan horas en silencio. 'Ver pendientes' solo consulta sin enviar; 'Ejecutar ahora' sí envía a los que ya cumplen la espera."
                                />
                            </div>
                            <div className="flex flex-wrap gap-2">
                                <Button
                                    type="button"
                                    variant="outline"
                                    onClick={() => handleRunFollowupSweep(true)}
                                    disabled={fuSweepLoading}
                                    className="text-xs font-medium h-8 px-3 rounded-xl border-slate-200 text-slate-700 hover:bg-slate-50"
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
                                    className="bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-medium h-8 px-3 rounded-xl"
                                >
                                    <Send className="w-3.5 h-3.5 mr-1.5" />
                                    Ejecutar ahora
                                </Button>
                            </div>

                            {fuSweepResult && (
                                <div className="rounded-xl bg-slate-50 border border-slate-200/80 p-3 text-xs space-y-2">
                                    <div className="text-slate-700 font-medium">
                                        Evaluados: {fuSweepResult.checked} · Listos: {fuSweepResult.due}
                                        {!fuSweepResult.dry_run
                                            ? ` · Enviados: ${fuSweepResult.sent} · Escalados: ${fuSweepResult.escalated}`
                                            : ''}
                                    </div>
                                    {Array.isArray(fuSweepResult.preview) && fuSweepResult.preview.length > 0 && (
                                        <div className="space-y-1 max-h-36 overflow-y-auto">
                                            {fuSweepResult.preview.map((item) => (
                                                <div
                                                    key={item.lead_id}
                                                    className="flex items-center justify-between text-[11px] bg-white border border-slate-200 rounded-lg px-2.5 py-1.5"
                                                >
                                                    <span className="font-medium text-slate-800">{item.lead_name}</span>
                                                    <span className="text-slate-500">
                                                        Toque {item.next_attempt} · {item.hours_silent}h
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

            {/* TAB 3: MENSAJES */}
            {activeTab === 'messages' && (
                <div className="space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                        <div className="inline-flex rounded-xl border border-slate-200 bg-slate-50 p-0.5 text-xs">
                            {(
                                [
                                    { id: 'prompts', label: 'Saludo y tono' },
                                    { id: 'handoff', label: 'Traspaso a asesor' },
                                    { id: 'playbooks', label: `Argumentos (${config.pain_playbooks.length})` },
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
                                className="bg-[#0176D3] hover:bg-[#0160AC] text-white text-xs font-semibold px-3.5 h-8 rounded-xl"
                            >
                                <Plus className="w-4 h-4 mr-1" /> Agregar argumento
                            </Button>
                        )}
                    </div>

                    {messagesSubTab === 'prompts' && (
                        <div className="space-y-5">
                            <div className="bg-white border border-slate-200/75 rounded-2xl p-5 space-y-3">
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                    <div>
                                        <h2 className="text-sm font-semibold text-slate-900">
                                            Identidad del especialista en WhatsApp
                                        </h2>
                                        <p className="text-xs text-slate-500 mt-0.5">
                                            El cliente nunca ve “Calificador IA” ni “bot” en su WhatsApp; solo ve este nombre y rol humano.
                                        </p>
                                    </div>
                                    <span className="px-2.5 py-1 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200/80 text-[11px] font-semibold">
                                        100% personalizable por empresa
                                    </span>
                                </div>
                                <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                                    <div>
                                        <label className="block text-[11.5px] font-medium text-slate-600 mb-1">
                                            Nombre que ve el cliente
                                        </label>
                                        <input
                                            type="text"
                                            maxLength={40}
                                            value={config.assistant_name}
                                            onChange={(e) => setConfig({ ...config, assistant_name: e.target.value })}
                                            placeholder="Ej: Ari, Sofía, Mateo"
                                            className="w-full px-3.5 py-2 rounded-xl border border-slate-200 text-xs text-slate-900 font-medium focus:ring-2 focus:ring-[#0176D3]/15 focus:border-[#0176D3] outline-none"
                                        />
                                    </div>
                                    <div>
                                        <label className="block text-[11.5px] font-medium text-slate-600 mb-1">
                                            Cargo o rol en el saludo
                                        </label>
                                        <input
                                            type="text"
                                            maxLength={80}
                                            value={config.assistant_role_title}
                                            onChange={(e) => setConfig({ ...config, assistant_role_title: e.target.value })}
                                            placeholder="Ej: especialista de atención"
                                            className="w-full px-3.5 py-2 rounded-xl border border-slate-200 text-xs text-slate-900 font-medium focus:ring-2 focus:ring-[#0176D3]/15 focus:border-[#0176D3] outline-none"
                                        />
                                    </div>
                                </div>
                            </div>

                            <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
                                <div className="bg-white border border-slate-200/75 rounded-2xl p-6 space-y-4">
                                    <div className="flex flex-wrap items-center justify-between gap-2">
                                        <h2 className="text-sm font-semibold text-slate-900">Primer saludo</h2>
                                        <span className="text-[11px] text-slate-400">
                                            {'{nombre}'}, {'{asistente}'}, {'{cargo_asistente}'}, {'{firma}'}, {'{empresa}'}, {'{dolor}'}
                                        </span>
                                    </div>
                                    <textarea
                                        rows={5}
                                        value={config.first_touch_template}
                                        onChange={(e) => setConfig({ ...config, first_touch_template: e.target.value })}
                                        className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-xs text-slate-800 leading-relaxed focus:ring-2 focus:ring-[#0176D3]/15 focus:border-[#0176D3] outline-none"
                                    />
                                    <div className="rounded-xl bg-[#F5F8FD] border border-slate-200/80 p-3.5 space-y-1">
                                        <div className="text-[11px] font-medium text-slate-500">Vista previa real en WhatsApp del cliente</div>
                                        <pre className="text-xs text-slate-800 whitespace-pre-wrap font-sans leading-relaxed">
                                            {firstTouchPreview}
                                        </pre>
                                    </div>
                                </div>

                                <div className="bg-white border border-slate-200/75 rounded-2xl p-6 space-y-3">
                                    <h2 className="text-sm font-semibold text-slate-900">Instrucciones generales</h2>
                                    <textarea
                                        rows={12}
                                        value={config.system_prompt}
                                        onChange={(e) => setConfig({ ...config, system_prompt: e.target.value })}
                                        className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-xs text-slate-800 leading-relaxed focus:ring-2 focus:ring-[#0176D3]/15 focus:border-[#0176D3] outline-none"
                                    />
                                </div>
                            </div>
                        </div>
                    )}

                    {messagesSubTab === 'handoff' && (
                        <div className="bg-white border border-slate-200/75 rounded-2xl p-6 space-y-4 max-w-3xl">
                            <h2 className="text-sm font-semibold text-slate-900">Traspaso a asesor</h2>

                            <div>
                                <label className="block text-xs font-medium text-slate-600 mb-1">
                                    Frases clave (separadas por coma)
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
                                    <label className="block text-xs font-medium text-slate-600 mb-1">
                                        Respuesta en horario laboral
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
                                    <label className="block text-xs font-medium text-slate-600 mb-1">
                                        Respuesta fuera de horario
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
                                <div key={pb.id} className="bg-white border border-slate-200/75 rounded-2xl p-5 space-y-3">
                                    <div className="flex items-center justify-between gap-2">
                                        <div className="flex items-center gap-2 flex-1">
                                            <ToggleSwitch
                                                checked={pb.is_active !== false}
                                                onChange={(val) => handleUpdatePlaybook(idx, { is_active: val })}
                                                label={pb.label}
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
                                                className="w-20 text-center font-semibold text-[11px] text-[#0176D3] bg-[#EEF5FC] border border-[#C6DEF7] rounded-lg px-2 py-1.5"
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
                                        <label className="block text-[11px] text-slate-500 mb-1">Palabras clave</label>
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
                                        <label className="block text-[11px] text-slate-500 mb-1">Módulos</label>
                                        <input
                                            type="text"
                                            value={pb.strong_modules}
                                            onChange={(e) => handleUpdatePlaybook(idx, { strong_modules: e.target.value })}
                                            className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs"
                                        />
                                    </div>

                                    <div>
                                        <label className="block text-[11px] text-slate-500 mb-1">Propuesta</label>
                                        <textarea
                                            rows={2}
                                            value={pb.value_proposition}
                                            onChange={(e) =>
                                                handleUpdatePlaybook(idx, { value_proposition: e.target.value })
                                            }
                                            className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs"
                                        />
                                    </div>

                                    <div>
                                        <label className="block text-[11px] text-slate-500 mb-1">Pregunta de cierre</label>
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

            {/* TAB 4: EQUIPO */}
            {activeTab === 'routing' && (
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
                    <div className="lg:col-span-7 space-y-4">
                        <div className="bg-white border border-slate-200/75 rounded-2xl p-6 space-y-4">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                                <div>
                                    <h2 className="text-sm font-semibold text-slate-900">Reglas de asignación</h2>
                                    <p className="text-xs text-slate-500 mt-0.5">
                                        Asigna qué asesor recibe cada demo según producto.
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
                                    className="bg-[#0176D3] hover:bg-[#0160AC] text-white text-xs font-semibold h-8 px-3.5 rounded-xl"
                                >
                                    <Plus className="w-4 h-4 mr-1" /> Nueva regla
                                </Button>
                            </div>

                            {editingRule && (
                                <div className="border border-[#C6DEF7] bg-[#F5F8FD] rounded-2xl p-4 space-y-3">
                                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                                        <div>
                                            <label className="block text-[11px] font-medium text-slate-600 mb-1">
                                                Nombre
                                            </label>
                                            <input
                                                type="text"
                                                value={editingRule.name || ''}
                                                onChange={(e) => setEditingRule({ ...editingRule, name: e.target.value })}
                                                placeholder="Ej. Demos ERP"
                                                className="w-full px-3 py-1.5 rounded-xl border border-slate-200 bg-white text-xs font-medium"
                                            />
                                        </div>
                                        <div>
                                            <label className="block text-[11px] font-medium text-slate-600 mb-1">
                                                Producto
                                            </label>
                                            <select
                                                value={editingRule.product_id || ''}
                                                onChange={(e) =>
                                                    setEditingRule({ ...editingRule, product_id: e.target.value || null })
                                                }
                                                className="w-full px-3 py-1.5 rounded-xl border border-slate-200 bg-white text-xs font-medium"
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
                                            <label className="block text-[11px] font-medium text-slate-600 mb-1">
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
                                                className="w-full px-3 py-1.5 rounded-xl border border-slate-200 bg-white text-xs font-medium"
                                            >
                                                <option value="round_robin">Rotación</option>
                                                <option value="fixed">Asesor fijo</option>
                                            </select>
                                        </div>
                                    </div>

                                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                        <div>
                                            <label className="block text-[11px] font-medium text-slate-600 mb-1">
                                                Responsables
                                            </label>
                                            <div className="max-h-36 overflow-y-auto bg-white border border-slate-200 rounded-xl p-2 space-y-1">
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
                                                                    className="accent-[#0176D3]"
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
                                            <label className="block text-[11px] font-medium text-slate-600 mb-1">
                                                Copia WhatsApp
                                            </label>
                                            <div className="max-h-36 overflow-y-auto bg-white border border-slate-200 rounded-xl p-2 space-y-1">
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
                                                                    className="accent-[#0176D3]"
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
                                            className="bg-[#0176D3] text-white text-xs font-semibold h-8 px-4 rounded-xl"
                                        >
                                            {savingRule ? 'Guardando...' : 'Guardar'}
                                        </Button>
                                    </div>
                                </div>
                            )}

                            {rules.length === 0 ? (
                                <div className="rounded-xl border border-dashed border-slate-200 p-6 text-center text-xs text-slate-500">
                                    Sin reglas configuradas. Crea una arriba para asignar demos y alertas.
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
                                                className="border border-slate-200 rounded-xl p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                                            >
                                                <div className="space-y-1">
                                                    <div className="flex items-center gap-2 flex-wrap">
                                                        <span className="text-xs font-semibold text-slate-900">{r.name}</span>
                                                        <span className="px-2 py-0.5 rounded-full text-[10px] font-medium bg-[#EEF5FC] text-[#0176D3]">
                                                            {prod ? prod.name : 'Todos'}
                                                        </span>
                                                        <span className="px-2 py-0.5 rounded-full text-[10px] font-medium bg-slate-100 text-slate-600">
                                                            {r.strategy === 'fixed' ? 'Fijo' : 'Rotación'}
                                                        </span>
                                                    </div>
                                                    <div className="text-[11px] text-slate-600">
                                                        {assignees || 'Sin asignar'}
                                                        {extras ? ` · Copia: ${extras}` : ''}
                                                    </div>
                                                </div>
                                                <div className="flex items-center gap-1.5">
                                                    <button
                                                        type="button"
                                                        onClick={() => setEditingRule(r)}
                                                        className="px-2.5 py-1 rounded-lg border border-slate-200 text-xs font-medium text-slate-700 hover:bg-slate-50"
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

                        <div className="bg-white border border-slate-200/75 rounded-2xl p-6 space-y-3">
                            <div className="flex items-center justify-between gap-2">
                                <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
                                    <Calendar className="w-4 h-4 text-[#0176D3]" />
                                    <span>Calendario y prioridad</span>
                                    <InfoHint
                                        align="left"
                                        text="Solo bloquea horarios por citas reales de Demo o Reunión del asesor asignado. Llamadas o invitaciones sin aceptar no bloquean demos."
                                    />
                                </div>
                                <span className="text-[11px] font-medium text-emerald-700">Prioridad Demos</span>
                            </div>

                            <div className="flex items-center justify-between gap-4">
                                <span className="text-xs text-slate-700">
                                    Sincronizar Google Calendar principal del asesor asignado
                                </span>
                                <ToggleSwitch
                                    checked={config.sync_google_calendar_busy}
                                    onChange={(val) => setConfig({ ...config, sync_google_calendar_busy: val })}
                                    label="Sincronizar Google Calendar"
                                />
                            </div>

                            <div className="flex items-center justify-between gap-4">
                                <span className="text-xs text-slate-700">
                                    Ignorar invitaciones sin aceptar y calendarios compartidos
                                </span>
                                <ToggleSwitch
                                    checked={config.ignore_unaccepted_calendar_invites}
                                    onChange={(val) =>
                                        setConfig({ ...config, ignore_unaccepted_calendar_invites: val })
                                    }
                                    label="Ignorar invitaciones opcionales"
                                />
                            </div>
                        </div>
                    </div>

                    <div className="lg:col-span-5 bg-white border border-slate-200/75 rounded-2xl divide-y divide-slate-100">
                        <div className="p-6 space-y-3">
                            <div className="flex items-center gap-2">
                                <Bell className="w-4 h-4 text-[#0176D3]" />
                                <h2 className="text-sm font-semibold text-slate-900">Alertas al equipo</h2>
                                <InfoHint
                                    align="right"
                                    text="Avisa por WhatsApp privado del asesor y campana del CRM cuando se agenda una demo, un prospecto pide video/información o solicita hablar con una persona. Los escalamientos siempre incluyen copia a los administradores activos."
                                />
                            </div>

                            <div className="rounded-xl bg-[#EEF5FC] border border-[#C6DEF7] px-3 py-2 text-[11px] text-[#032D60] leading-snug">
                                <span className="font-semibold">Escalamiento por niveles:</span>{' '}
                                {config.notify_admins_on_all_handoffs
                                    ? 'Nivel 1 (regla) y Nivel 2 (respaldo SLA + admins) reciben alerta inmediata en todos los traspasos.'
                                    : 'Nivel 1 (equipo en regla) atiende traspasos normales; Nivel 2 (respaldo SLA + admins) entra al instante solo por fricción o SLA vencido.'}
                            </div>

                            <div className="space-y-2.5 text-xs">
                                {[
                                    { key: 'notify_on_demo_booked' as const, label: 'Al agendar demo' },
                                    { key: 'notify_on_handoff' as const, label: 'Al pedir hablar con asesor' },
                                    { key: 'notify_on_urgent_intake' as const, label: 'Al entrar lead urgente' },
                                    { key: 'notify_advisors_24_7' as const, label: 'Notificar también de noche' },
                                    { key: 'notify_admins_on_all_handoffs' as const, label: 'Copiar a admins en todos los traspasos' },
                                ].map((item) => (
                                    <div key={item.key} className="flex items-center justify-between gap-3">
                                        <span className="text-slate-700">{item.label}</span>
                                        <ToggleSwitch
                                            checked={Boolean(config[item.key])}
                                            onChange={(val) => setConfig({ ...config, [item.key]: val })}
                                            label={item.label}
                                        />
                                    </div>
                                ))}
                            </div>

                            <div className="flex items-center gap-4 pt-2 border-t border-slate-100 text-xs">
                                <label className="inline-flex items-center gap-1.5 cursor-pointer text-slate-600">
                                    <input
                                        type="checkbox"
                                        checked={config.notify_channels.whatsapp}
                                        onChange={(e) =>
                                            setConfig({
                                                ...config,
                                                notify_channels: { ...config.notify_channels, whatsapp: e.target.checked },
                                            })
                                        }
                                        className="accent-[#0176D3]"
                                    />
                                    WhatsApp
                                </label>
                                <label className="inline-flex items-center gap-1.5 cursor-pointer text-slate-600">
                                    <input
                                        type="checkbox"
                                        checked={config.notify_channels.crm_alert}
                                        onChange={(e) =>
                                            setConfig({
                                                ...config,
                                                notify_channels: { ...config.notify_channels, crm_alert: e.target.checked },
                                            })
                                        }
                                        className="accent-[#0176D3]"
                                    />
                                    Campana CRM
                                </label>
                            </div>

                            <div className="pt-2 space-y-2">
                                <select
                                    value={testAdvisorId}
                                    onChange={(e) => {
                                        setTestAdvisorId(e.target.value);
                                        setQuickPhone('');
                                        setEditingPhone(false);
                                    }}
                                    className="w-full px-3 py-1.5 rounded-xl border border-slate-200 text-xs font-medium"
                                >
                                    {team.map((m) => (
                                        <option key={m.id} value={m.id}>
                                            {m.full_name || m.email} {m.phone ? `(${m.phone})` : '— Sin teléfono'}
                                        </option>
                                    ))}
                                </select>

                                {selectedTestAdvisor && selectedTestAdvisor.phone && !editingPhone && (
                                    <div className="flex items-center justify-between gap-2 px-1 text-[11px]">
                                        <span className="text-slate-500 truncate">{selectedTestAdvisor.email}</span>
                                        <div className="flex items-center gap-3 shrink-0">
                                            <button
                                                type="button"
                                                onClick={() => {
                                                    setQuickPhone(selectedTestAdvisor.phone || '');
                                                    setEditingPhone(true);
                                                }}
                                                className="font-medium text-[#0176D3] hover:underline"
                                            >
                                                Editar
                                            </button>
                                            <button
                                                type="button"
                                                onClick={handleClearQuickPhone}
                                                disabled={savingPhone}
                                                className="font-medium text-slate-400 hover:text-rose-600 hover:underline disabled:opacity-50"
                                            >
                                                Quitar
                                            </button>
                                        </div>
                                    </div>
                                )}

                                {selectedTestAdvisor && (!selectedTestAdvisor.phone || editingPhone) && (
                                    <div
                                        className={`rounded-xl border p-3 space-y-2 ${
                                            editingPhone
                                                ? 'bg-slate-50 border-slate-200'
                                                : 'bg-amber-50/80 border-amber-200/80'
                                        }`}
                                    >
                                        <p
                                            className={`text-[11px] font-medium ${
                                                editingPhone ? 'text-slate-700' : 'text-amber-900'
                                            }`}
                                        >
                                            {editingPhone
                                                ? `Editar WhatsApp de ${selectedTestAdvisor.full_name || selectedTestAdvisor.email} (${selectedTestAdvisor.email}):`
                                                : `Falta el WhatsApp de ${selectedTestAdvisor.full_name || selectedTestAdvisor.email} (${selectedTestAdvisor.email}) para enviarle alertas.`}
                                        </p>
                                        <div className="flex items-center gap-2">
                                            <input
                                                type="tel"
                                                value={quickPhone}
                                                onChange={(e) => setQuickPhone(e.target.value)}
                                                placeholder="Ej. +503 7000-0000"
                                                className={`flex-1 min-w-0 px-2.5 py-1.5 rounded-lg border bg-white text-xs text-slate-800 ${
                                                    editingPhone ? 'border-slate-200' : 'border-amber-200'
                                                }`}
                                            />
                                            <Button
                                                type="button"
                                                onClick={handleSaveQuickPhone}
                                                disabled={savingPhone || !quickPhone.trim()}
                                                className="bg-[#0176D3] hover:bg-[#0160AC] text-white text-xs font-semibold h-7 px-3 rounded-lg shrink-0"
                                            >
                                                {savingPhone ? (
                                                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                                ) : (
                                                    'Guardar'
                                                )}
                                            </Button>
                                            {editingPhone && (
                                                <button
                                                    type="button"
                                                    onClick={() => {
                                                        setEditingPhone(false);
                                                        setQuickPhone('');
                                                    }}
                                                    className="text-[11px] font-medium text-slate-500 hover:text-slate-800 px-1"
                                                >
                                                    Cancelar
                                                </button>
                                            )}
                                        </div>
                                    </div>
                                )}

                                <Button
                                    type="button"
                                    variant="outline"
                                    onClick={handleSendTestAdvisorAlert}
                                    disabled={sendingTestWa || !testAdvisorId || !selectedTestAdvisor?.phone}
                                    className="w-full text-xs font-medium h-8 rounded-xl border-slate-200 text-slate-700 hover:bg-slate-50"
                                >
                                    {sendingTestWa ? (
                                        <Loader2 className="w-3.5 h-3.5 mr-1.5 animate-spin" />
                                    ) : (
                                        <Send className="w-3.5 h-3.5 mr-1.5" />
                                    )}
                                    Enviar alerta de prueba
                                </Button>

                                <p className="text-[11px] text-slate-400">
                                    ¿Cambiar el nombre de un asesor?{' '}
                                    <Link to="/company/team" className="text-[#0176D3] hover:underline font-medium">
                                        Ir a Equipo
                                    </Link>
                                </p>
                            </div>
                        </div>

                        <div className="p-6 space-y-3">
                            <div className="inline-flex items-center gap-1">
                                <h3 className="text-xs font-semibold text-slate-900">Escalamiento SLA</h3>
                                <InfoHint
                                    align="right"
                                    text="Si un prospecto pide hablar con un asesor y nadie le contesta dentro de estos minutos, el sistema avisa automáticamente al respaldo."
                                />
                            </div>
                            <div className="grid grid-cols-2 gap-2.5">
                                <div>
                                    <label className="block text-[11px] text-slate-500 mb-1">Espera máx. (min)</label>
                                    <input
                                        type="number"
                                        min={5}
                                        max={240}
                                        value={config.sla_escalation_minutes}
                                        onChange={(e) =>
                                            setConfig({ ...config, sla_escalation_minutes: Number(e.target.value) || 15 })
                                        }
                                        className="w-full px-3 py-1.5 rounded-xl border border-slate-200 text-xs font-medium"
                                    />
                                </div>
                                <div>
                                    <label className="block text-[11px] text-slate-500 mb-1">Respaldo</label>
                                    <select
                                        value={config.sla_backup_user_id || ''}
                                        onChange={(e) =>
                                            setConfig({ ...config, sla_backup_user_id: e.target.value || null })
                                        }
                                        className="w-full px-2.5 py-1.5 rounded-xl border border-slate-200 text-xs font-medium"
                                    >
                                        <option value="">Admin automático</option>
                                        {team.map((m) => (
                                            <option key={m.id} value={m.id}>
                                                {m.full_name || m.email}
                                            </option>
                                        ))}
                                    </select>
                                </div>
                            </div>
                            <Button
                                type="button"
                                variant="outline"
                                onClick={handleRunSlaCheck}
                                disabled={runningSla}
                                className="w-full text-xs font-medium h-8 rounded-xl"
                            >
                                {runningSla ? (
                                    <Loader2 className="w-3.5 h-3.5 mr-1 animate-spin" />
                                ) : (
                                    <RefreshCw className="w-3.5 h-3.5 mr-1" />
                                )}
                                Revisar SLA ahora
                            </Button>
                        </div>
                    </div>
                </div>
            )}

            {/* TAB 5: COLA */}
            {activeTab === 'sessions' && (
                <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
                    <div className="xl:col-span-7 space-y-4">
                        <div className="bg-white border border-slate-200/75 rounded-2xl p-5 space-y-3">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                                <div className="flex items-center gap-2.5">
                                    <FileSpreadsheet className="w-4 h-4 text-emerald-600 shrink-0" />
                                    <h2 className="text-sm font-semibold text-slate-900">Pendientes de Google Sheets</h2>
                                </div>

                                <div className="inline-flex rounded-xl border border-slate-200 bg-slate-50 p-0.5 text-[11px]">
                                    {(
                                        [
                                            { id: 'today', label: `Hoy (${sheetCounts.today.length})` },
                                            { id: '7d', label: `7d (${sheetCounts.week.length})` },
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
                                <p className="py-4 text-center text-xs text-slate-400">
                                    Sin leads pendientes en este rango.
                                </p>
                            ) : (
                                <>
                                    <div className="flex items-center justify-between text-[11px] text-slate-500">
                                        <span>{filteredSheetLeads.length} lead(s)</span>
                                        <button
                                            type="button"
                                            onClick={handleSelectAllFilteredSheetLeads}
                                            className="font-medium text-[#0176D3] hover:underline"
                                        >
                                            {selectableFilteredIds.length > 0 &&
                                            selectableFilteredIds.every((id) => selectedSheetLeadIds.includes(id))
                                                ? 'Limpiar selección'
                                                : 'Seleccionar todos'}
                                        </button>
                                    </div>

                                    <div className="space-y-1.5 max-h-[200px] overflow-y-auto pr-1">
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
                                                            ? 'bg-[#EEF5FC]/60 border-[#0176D3]/40 cursor-pointer'
                                                            : 'bg-white border-slate-200 hover:bg-slate-50 cursor-pointer'
                                                    }`}
                                                >
                                                    <input
                                                        type="checkbox"
                                                        disabled={!hasPhone}
                                                        checked={checked}
                                                        onChange={() => handleToggleSelectSheetLead(lead.id)}
                                                        className="mt-0.5 w-3.5 h-3.5 accent-[#0176D3]"
                                                    />
                                                    <div className="flex-1 min-w-0">
                                                        <div className="flex items-center justify-between gap-1.5">
                                                            <span className="font-semibold text-slate-900 truncate">
                                                                {lead.name}
                                                            </span>
                                                            <span className="text-[10px] text-slate-500 shrink-0">
                                                                {formatSheetLeadTime(lead.created_at, activeTz, todayDateKey)}
                                                            </span>
                                                        </div>
                                                        <div className="flex items-center gap-1.5 mt-0.5 text-[11px] text-slate-500">
                                                            <span>{lead.phone || 'Sin teléfono'}</span>
                                                            {painLabel && <span>· {painLabel}</span>}
                                                        </div>
                                                    </div>
                                                </label>
                                            );
                                        })}
                                    </div>
                                </>
                            )}

                            <div className="pt-2 border-t border-slate-100 flex items-center justify-between gap-2">
                                <span className="text-[11px] text-slate-500">
                                    {!config.is_enabled || !savedConfigIsEnabled
                                        ? 'Activa el motor arriba y guarda primero.'
                                        : config.mode === 'auto'
                                        ? 'Envío inmediato por WhatsApp.'
                                        : 'Prepara borradores abajo.'}
                                </span>
                                <Button
                                    type="button"
                                    onClick={handleEnrollSelectedSheetLeads}
                                    disabled={
                                        enrollingBatch ||
                                        selectedSheetLeadIds.length === 0 ||
                                        !config.is_enabled ||
                                        !savedConfigIsEnabled
                                    }
                                    className="bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-medium h-8 px-3.5 rounded-xl shrink-0"
                                >
                                    {enrollingBatch ? (
                                        <Loader2 className="w-3.5 h-3.5 mr-1.5 animate-spin" />
                                    ) : (
                                        <Send className="w-3.5 h-3.5 mr-1.5" />
                                    )}
                                    Iniciar ({selectedSheetLeadIds.length})
                                </Button>
                            </div>
                        </div>

                        <div className="bg-white border border-slate-200/75 rounded-2xl p-5 space-y-3">
                            <div className="flex items-center justify-between">
                                <h2 className="text-sm font-semibold text-slate-900">Borradores y sesiones</h2>
                                <button
                                    type="button"
                                    onClick={loadAll}
                                    className="p-1.5 rounded-lg border border-slate-200 hover:bg-slate-50 text-slate-500"
                                    title="Actualizar"
                                >
                                    <RefreshCw className="w-3.5 h-3.5" />
                                </button>
                            </div>

                            {sessions.length === 0 ? (
                                <p className="py-6 text-center text-xs text-slate-400">Sin conversaciones registradas.</p>
                            ) : (
                                <div className="space-y-2.5 max-h-[560px] overflow-y-auto pr-1">
                                    {sessions.map((s) => {
                                        const badge = STATUS_BADGE[s.status] || {
                                            label: s.status,
                                            cls: 'bg-slate-100 text-slate-600 border-slate-200',
                                        };
                                        const advisor = team.find((m) => m.id === s.assigned_advisor_id);
                                        const draftText =
                                            draftEdits[s.lead_id] ?? s.last_ai_draft ?? s.first_message_draft ?? '';
                                        return (
                                            <div key={s.id} className="border border-slate-200 rounded-xl p-3.5 space-y-2">
                                                <div className="flex flex-wrap items-center justify-between gap-2">
                                                    <div>
                                                        <div className="text-xs font-semibold text-slate-900">
                                                            {s.leads?.name || 'Prospecto'}
                                                            {s.leads?.company_name ? (
                                                                <span className="font-normal text-slate-500">
                                                                    {' '}
                                                                    · {s.leads.company_name}
                                                                </span>
                                                            ) : null}
                                                        </div>
                                                        <div className="text-[11px] text-slate-400">
                                                            {s.leads?.phone || 'Sin tel.'} · {s.turn_count} turnos
                                                            {advisor ? ` · ${advisor.full_name}` : ''}
                                                        </div>
                                                    </div>

                                                    <div className="flex flex-wrap items-center gap-1.5">
                                                        {s.recovered_after_followup && (
                                                            <span className="px-2 py-0.5 rounded-full border text-[10px] font-medium bg-emerald-50 text-emerald-700 border-emerald-200">
                                                                Rescatado
                                                            </span>
                                                        )}
                                                        {(Number(s.followup_count) || 0) > 0 && (
                                                            <span className="px-2 py-0.5 rounded-full border text-[10px] font-medium bg-[#EEF5FC] text-[#0176D3] border-[#C6DEF7]">
                                                                Seg. {s.followup_count}/{config.followup_max_attempts}
                                                            </span>
                                                        )}
                                                        {s.followup_exhausted_at && (
                                                            <span className="px-2 py-0.5 rounded-full border text-[10px] font-medium bg-amber-50 text-amber-700 border-amber-200">
                                                                Agotado
                                                            </span>
                                                        )}
                                                        <span
                                                            className={`px-2 py-0.5 rounded-full border text-[10px] font-medium ${badge.cls}`}
                                                        >
                                                            {badge.label}
                                                        </span>
                                                        <Link
                                                            to={`/leads?lead=${s.lead_id}`}
                                                            className="p-1 rounded-lg border border-slate-200 text-slate-500 hover:text-[#0176D3]"
                                                            title="Abrir ficha"
                                                        >
                                                            <ExternalLink className="w-3.5 h-3.5" />
                                                        </Link>
                                                        {(s.status === 'active' || s.status === 'paused') && (
                                                            <button
                                                                type="button"
                                                                onClick={() => handleToggleSessionPause(s)}
                                                                className="p-1 rounded-lg border border-slate-200 text-slate-500 hover:bg-slate-50"
                                                                title={s.status === 'active' ? 'Pausar' : 'Reactivar'}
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
                                                            className="bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-medium h-8 px-3 rounded-xl"
                                                        >
                                                            {sendingDraftId === s.lead_id ? (
                                                                <Loader2 className="w-3.5 h-3.5 mr-1.5 animate-spin" />
                                                            ) : (
                                                                <Send className="w-3.5 h-3.5 mr-1.5" />
                                                            )}
                                                            Aprobar y enviar
                                                        </Button>
                                                    </div>
                                                )}

                                                {s.booked_meet_link && (
                                                    <div className="flex items-center gap-2 text-[11px] text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-lg px-2.5 py-1.5">
                                                        <Calendar className="w-3.5 h-3.5 shrink-0" />
                                                        <span>
                                                            {s.booked_start_time
                                                                ? new Date(s.booked_start_time).toLocaleString('es-SV')
                                                                : 'Demo'}{' '}
                                                            ·{' '}
                                                            <a
                                                                href={s.booked_meet_link}
                                                                target="_blank"
                                                                rel="noreferrer"
                                                                className="underline font-medium"
                                                            >
                                                                Abrir Meet
                                                            </a>
                                                        </span>
                                                    </div>
                                                )}

                                                {s.handoff_reason && (
                                                    <div className="text-[11px] text-slate-600 bg-slate-50 rounded-lg px-2.5 py-1.5">
                                                        {s.handoff_reason}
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

                    <div className="xl:col-span-5 bg-white border border-slate-200/75 rounded-2xl p-6 space-y-4">
                        <div className="flex items-center justify-between">
                            <h2 className="text-sm font-semibold text-slate-900">Simulador</h2>
                            <button
                                type="button"
                                onClick={() => {
                                    setSimHistory([]);
                                    setSimOfferedSlots([]);
                                    setSimResult(null);
                                }}
                                className="text-xs font-medium text-slate-500 hover:text-slate-800"
                            >
                                Limpiar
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
                                placeholder="Dolor"
                                className="px-2.5 py-1.5 rounded-xl border border-slate-200 text-xs"
                            />
                        </div>

                        <div className="flex items-center justify-between gap-2 text-xs">
                            <span className="text-slate-500">Horario:</span>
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
                                    10:00 AM
                                </button>
                                <button
                                    type="button"
                                    onClick={() => setSimTimeMode('night')}
                                    className={`px-2.5 py-1 rounded-lg font-medium transition ${
                                        simTimeMode === 'night'
                                            ? 'bg-[#EEF5FC] text-[#0176D3] font-semibold'
                                            : 'text-slate-500'
                                    }`}
                                >
                                    10:00 PM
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
                                1er saludo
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
                                Pedir demo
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
                                Pedir asesor
                            </button>
                        </div>

                        <div className="flex gap-2">
                            <input
                                type="text"
                                value={simIncoming}
                                onChange={(e) => setSimIncoming(e.target.value)}
                                placeholder="Respuesta del prospecto…"
                                className="flex-1 px-3 py-1.5 rounded-xl border border-slate-200 text-xs"
                                onKeyDown={(e) => {
                                    if (e.key === 'Enter' && !simRunning) handleRunSimulation();
                                }}
                            />
                            <Button
                                type="button"
                                onClick={() => handleRunSimulation()}
                                disabled={simRunning}
                                className="bg-[#0176D3] hover:bg-[#0160AC] text-white text-xs font-semibold h-8 px-3.5 rounded-xl"
                            >
                                {simRunning ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : 'Probar'}
                            </Button>
                        </div>

                        <div className="rounded-xl bg-slate-50 border border-slate-200/80 p-3.5 min-h-[180px] max-h-[320px] overflow-y-auto space-y-2 text-xs">
                            {simHistory.length === 0 ? (
                                <p className="text-slate-400 text-center py-8">
                                    Elige una prueba rápida o escribe un mensaje arriba.
                                </p>
                            ) : (
                                simHistory.map((line, i) => (
                                    <div
                                        key={i}
                                        className={`p-2.5 rounded-xl whitespace-pre-wrap ${
                                            line.startsWith('Prospecto:')
                                                ? 'bg-white border border-slate-200 text-slate-800 ml-6'
                                                : 'bg-[#EEF5FC] border border-[#C6DEF7] text-slate-900 mr-6'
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
                                    <strong>Acción:</strong> {simResult.action} ·{' '}
                                    <strong>Argumento:</strong> {simResult.matched_playbook || 'General'} ·{' '}
                                    <strong>Responde:</strong> {simResult.will_respond_at_this_hour ? 'Sí' : 'No'}
                                </div>
                                {simResult.advisor_alert_preview && (
                                    <div className="mt-2 p-2.5 rounded-lg bg-emerald-50 border border-emerald-200 text-slate-800 whitespace-pre-wrap">
                                        <div className="font-semibold text-emerald-800 mb-1 flex items-center gap-1">
                                            <AlertTriangle className="w-3.5 h-3.5" /> Alerta WhatsApp al asesor:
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
