import { useEffect, useState } from 'react';
import {
    AlertTriangle,
    CheckCircle2,
    Loader2,
    MessageCircle,
    Play,
    ShieldAlert,
    ShieldCheck,
    X,
} from 'lucide-react';
import toast from 'react-hot-toast';
import {
    metaAdsService,
    type MetaAdsGuardrailEvent,
    type MetaAdsGuardrailRule,
    type MetaAdsMonitorHeartbeat,
} from '../../services/social/metaAdsService';
import { fmtUsd, formatMonitorHeartbeat } from './campaignDisplayUtils';

interface MetaGuardrailModalProps {
    open: boolean;
    companyId: string;
    selectedAdAccountId?: string;
    initialRule?: MetaAdsGuardrailRule | null;
    initialEvents?: MetaAdsGuardrailEvent[];
    initialHeartbeat?: MetaAdsMonitorHeartbeat | null;
    canManage?: boolean;
    onClose: () => void;
    onUpdated: () => void;
}

const RULE_LABELS: Record<string, string> = {
    daily_overspend: 'Sobregasto diario',
    max_daily_spend: 'Tope diario máximo',
    lifetime_end_rush: 'Quemado fin de campaña (lifetime)',
    zero_leads_high_spend: 'Gasto sin leads',
    high_cpl: 'CPL disparado',
};

const OUTBOX_STATUS_LABELS: Record<string, string> = {
    pending: 'En cola (esperando al puente WhatsApp)',
    dispatched: 'Despachado al puente WhatsApp',
    sent: 'Entregado a WhatsApp',
    error: 'Error al enviar',
};

export function MetaGuardrailModal({
    open,
    companyId,
    selectedAdAccountId,
    initialRule,
    initialEvents,
    initialHeartbeat,
    canManage = true,
    onClose,
    onUpdated,
}: MetaGuardrailModalProps) {
    const [enabled, setEnabled] = useState(true);
    const [autoPauseEnabled, setAutoPauseEnabled] = useState(true);
    const [dailyTolerancePct, setDailyTolerancePct] = useState('120');
    const [maxDailySpendUsd, setMaxDailySpendUsd] = useState('');
    const [maxCplUsd, setMaxCplUsd] = useState('18');
    const [minSpendForCplUsd, setMinSpendForCplUsd] = useState('20');
    const [blockLifetimeRush, setBlockLifetimeRush] = useState(true);
    const [lifetimeRushCapUsd, setLifetimeRushCapUsd] = useState('35');
    const [notifyEmail, setNotifyEmail] = useState('');
    const [notifyWhatsapp, setNotifyWhatsapp] = useState('');
    const [events, setEvents] = useState<MetaAdsGuardrailEvent[]>(initialEvents || []);
    const [heartbeat, setHeartbeat] = useState<MetaAdsMonitorHeartbeat | null>(initialHeartbeat || null);
    const [loading, setLoading] = useState(false);
    const [saving, setSaving] = useState(false);
    const [checkingNow, setCheckingNow] = useState(false);
    const [sendingTest, setSendingTest] = useState(false);
    const [testOutbox, setTestOutbox] = useState<{ id: string; number: string; status: string; error: string | null } | null>(null);

    const applyRuleToForm = (r: MetaAdsGuardrailRule | null | undefined) => {
        if (!r) {
            setEnabled(true);
            setAutoPauseEnabled(true);
            setDailyTolerancePct('120');
            setMaxDailySpendUsd('');
            setMaxCplUsd('18');
            setMinSpendForCplUsd('20');
            setBlockLifetimeRush(true);
            setLifetimeRushCapUsd('35');
            setNotifyEmail('');
            setNotifyWhatsapp('');
            return;
        }
        setEnabled(r.enabled !== false);
        setAutoPauseEnabled(r.auto_pause_enabled !== false);
        setDailyTolerancePct(String(r.daily_budget_tolerance_pct || 120));
        setMaxDailySpendUsd(r.max_daily_spend_usd ? String(r.max_daily_spend_usd) : '');
        setMaxCplUsd(String(r.max_cpl_usd || 18));
        setMinSpendForCplUsd(String(r.min_spend_for_cpl_usd || 20));
        setBlockLifetimeRush(r.block_lifetime_end_rush !== false);
        setLifetimeRushCapUsd(String(r.lifetime_rush_daily_cap_usd || 35));
        setNotifyEmail(r.notify_email || '');
        setNotifyWhatsapp(r.notify_whatsapp_phone || '');
    };

    // Hydrate ONLY when the modal opens or companyId changes — never wipe in-progress edits on parent re-renders
    useEffect(() => {
        if (!open) {
            setTestOutbox(null);
            return;
        }
        if (!companyId) return;
        applyRuleToForm(initialRule);
        if (initialEvents) setEvents(initialEvents);
        if (initialHeartbeat !== undefined) setHeartbeat(initialHeartbeat || null);

        let cancelled = false;
        setLoading(true);
        metaAdsService
            .getGuardrailStatus(companyId)
            .then((res) => {
                if (cancelled) return;
                applyRuleToForm(res.default_rule || null);
                setEvents(res.events || []);
                if (res.monitor_heartbeat !== undefined) setHeartbeat(res.monitor_heartbeat || null);
            })
            .catch(() => {
                // Keep initial values if load fails
            })
            .finally(() => {
                if (!cancelled) setLoading(false);
            });
        return () => {
            cancelled = true;
        };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [open, companyId]);

    // Poll the WhatsApp test message status until it leaves the queue (max ~60 s), guarded against unmount
    useEffect(() => {
        if (!open || !testOutbox || ['sent', 'error', 'timeout'].includes(testOutbox.status)) return;
        let cancelled = false;
        let attempts = 0;
        let timerId: number | null = null;

        const poll = async () => {
            if (cancelled) return;
            attempts++;
            try {
                const res = await metaAdsService.getGuardrailTestAlertStatus(companyId, testOutbox.id);
                if (cancelled) return;
                setTestOutbox((prev) =>
                    prev ? { ...prev, status: res.outbox.status, error: res.outbox.error } : prev,
                );
                if (res.outbox.status === 'sent' || res.outbox.status === 'error') return;
            } catch {
                // ignore transient errors
            }
            if (cancelled) return;
            if (attempts >= 12) {
                setTestOutbox((prev) =>
                    prev && !['sent', 'error'].includes(prev.status)
                        ? { ...prev, status: 'timeout', error: 'Aún en cola tras 60s. Revisa el estado del puente WhatsApp.' }
                        : prev,
                );
                return;
            }
            timerId = window.setTimeout(poll, 5000);
        };

        timerId = window.setTimeout(poll, 5000);
        return () => {
            cancelled = true;
            if (timerId !== null) window.clearTimeout(timerId);
        };
    }, [open, companyId, testOutbox?.id]);

    useEffect(() => {
        if (!open) return;
        const onKey = (e: KeyboardEvent) => {
            if (e.key === 'Escape') onClose();
        };
        window.addEventListener('keydown', onKey);
        return () => window.removeEventListener('keydown', onKey);
    }, [open, onClose]);

    if (!open) return null;

    const monitorStatus = formatMonitorHeartbeat(heartbeat);

    const handleSave = async () => {
        if (!canManage) {
            toast.error('Solo un administrador puede cambiar las reglas de protección.');
            return;
        }
        setSaving(true);
        try {
            await metaAdsService.saveGuardrailRule(companyId, {
                ad_account_id: selectedAdAccountId || null,
                campaign_id: null,
                enabled,
                auto_pause_enabled: autoPauseEnabled,
                daily_budget_tolerance_pct: Math.max(105, Math.min(300, Number(dailyTolerancePct) || 120)),
                max_daily_spend_usd:
                    maxDailySpendUsd.trim() && Number(maxDailySpendUsd) > 0
                        ? Number(maxDailySpendUsd)
                        : null,
                max_cpl_usd: Math.max(2, Number(maxCplUsd) || 18),
                min_spend_for_cpl_usd: Math.max(5, Number(minSpendForCplUsd) || 20),
                block_lifetime_end_rush: blockLifetimeRush,
                lifetime_rush_daily_cap_usd: Math.max(5, Number(lifetimeRushCapUsd) || 35),
                notify_email: notifyEmail.trim() || null,
                notify_whatsapp_phone: notifyWhatsapp.trim() || null,
            });
            toast.success('Reglas de protección automática guardadas');
            onUpdated();
            onClose();
        } catch (err: any) {
            toast.error(err?.message || 'Error guardando reglas de protección');
        } finally {
            setSaving(false);
        }
    };

    const handleCheckNow = async () => {
        if (!canManage) {
            toast.error('Solo un administrador puede ejecutar una revisión en vivo de campañas.');
            return;
        }
        if (autoPauseEnabled && !window.confirm('¿Revisar todas las campañas activas ahora? Si alguna rompe tus topes, se auto-pausará en Meta.')) {
            return;
        }
        setCheckingNow(true);
        try {
            const res = await metaAdsService.runGuardrailCheckNow(companyId, {
                ad_account_id: selectedAdAccountId || null,
                dry_run: false,
            });
            if (res.paused_count > 0) {
                toast.success(`${res.paused_count} campaña(s) auto-pausada(s) y verificada(s) en Meta`);
            } else if (res.triggered_count > 0) {
                toast(`${res.triggered_count} alerta(s) detectada(s) en tus campañas activas`);
            } else {
                toast.success(
                    `Todo en orden: ${res.checked_campaigns} campaña(s) activa(s) revisada(s) sin sobregasto`,
                );
            }
            const status = await metaAdsService.getGuardrailStatus(companyId).catch(() => null);
            if (status?.events) setEvents(status.events);
            if (status?.monitor_heartbeat !== undefined) setHeartbeat(status.monitor_heartbeat || null);
            onUpdated();
        } catch (err: any) {
            toast.error(err?.message || 'Error ejecutando revisión de campañas');
        } finally {
            setCheckingNow(false);
        }
    };

    const handleSendTest = async () => {
        if (!canManage) {
            toast.error('Solo un administrador puede enviar la prueba.');
            return;
        }
        setSendingTest(true);
        try {
            const res = await metaAdsService.sendGuardrailTestAlert(companyId, notifyWhatsapp.trim() || null);
            setTestOutbox({ id: res.outbox_id, number: res.number, status: 'pending', error: null });
            toast.success(`Prueba enviada a WhatsApp +${res.number}`);
        } catch (err: any) {
            toast.error(err?.message || 'No se pudo enviar la prueba de WhatsApp');
        } finally {
            setSendingTest(false);
        }
    };

    const handleAck = async (eventId: string) => {
        if (!canManage) {
            toast.error('Solo un administrador puede marcar alertas como revisadas.');
            return;
        }
        try {
            await metaAdsService.acknowledgeGuardrailEvent(companyId, eventId);
            setEvents((prev) =>
                prev.map((ev) =>
                    ev.id === eventId ? { ...ev, acknowledged_at: new Date().toISOString() } : ev,
                ),
            );
            onUpdated();
        } catch (err: any) {
            toast.error(err?.message || 'No se pudo marcar como leída');
        }
    };

    return (
        <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-[2px] p-3 sm:p-4"
            onClick={onClose}
            role="dialog"
            aria-modal="true"
            aria-label="Protección automática de presupuesto Meta Ads"
        >
            <div
                onClick={(e) => e.stopPropagation()}
                className="w-full max-w-2xl max-h-[92vh] bg-white rounded-2xl border border-slate-200 shadow-2xl flex flex-col overflow-hidden"
            >
                <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between gap-3 bg-slate-50/70">
                    <div className="flex items-center gap-2.5">
                        <div
                            className={`w-9 h-9 rounded-xl flex items-center justify-center ${
                                enabled ? 'bg-emerald-100 text-emerald-700' : 'bg-slate-200 text-slate-600'
                            }`}
                        >
                            {enabled ? <ShieldCheck className="w-5 h-5" /> : <ShieldAlert className="w-5 h-5" />}
                        </div>
                        <div>
                            <h3 className="text-sm sm:text-base font-extrabold text-slate-900">
                                Monitor automático anti-sobregasto (cada 15 min)
                            </h3>
                            <p className="text-[11px] text-slate-500">
                                Vigila tus campañas activas en Meta y auto-pausa al detectar exceso de gasto o CPL alto.
                            </p>
                        </div>
                    </div>

                    <button
                        type="button"
                        onClick={onClose}
                        className="p-2 rounded-xl text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
                    >
                        <X className="w-4 h-4" />
                    </button>
                </div>

                <div className="flex-1 overflow-y-auto p-5 space-y-4 text-xs">
                    <div
                        data-testid="guardrail-heartbeat"
                        className={`flex flex-wrap items-center justify-between gap-2 rounded-xl border px-3.5 py-2.5 ${
                            monitorStatus.tone === 'ok'
                                ? 'border-emerald-200 bg-emerald-50/70 text-emerald-900'
                                : monitorStatus.tone === 'late'
                                  ? 'border-amber-200 bg-amber-50 text-amber-900'
                                  : 'border-rose-200 bg-rose-50 text-rose-900'
                        }`}
                    >
                        <div className="flex items-center gap-2 min-w-0">
                            <span
                                className={`w-2 h-2 rounded-full shrink-0 ${
                                    monitorStatus.tone === 'ok'
                                        ? 'bg-emerald-500 animate-pulse'
                                        : monitorStatus.tone === 'late'
                                          ? 'bg-amber-500'
                                          : 'bg-rose-600'
                                }`}
                            />
                            <span className="font-bold">{monitorStatus.label}</span>
                        </div>
                        <span className="text-[11px] opacity-85">{monitorStatus.detail}</span>
                    </div>

                    {!canManage && (
                        <div className="rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-[11.5px] text-slate-700">
                            Modo lectura: solo un administrador de la empresa puede cambiar estas reglas.
                        </div>
                    )}

                    {loading && (
                        <div className="flex items-center gap-2 text-slate-500 text-xs">
                            <Loader2 className="w-3.5 h-3.5 animate-spin" /> Cargando reglas activas…
                        </div>
                    )}

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <label className="flex items-center justify-between gap-3 p-3.5 rounded-xl border border-slate-200 bg-white cursor-pointer">
                            <div>
                                <div className="font-bold text-slate-900">Monitor automático (15 min)</div>
                                <div className="text-[11px] text-slate-500">Revisa tus campañas en Meta 24/7</div>
                            </div>
                            <input
                                type="checkbox"
                                checked={enabled}
                                onChange={(e) => setEnabled(e.target.checked)}
                                className="w-4 h-4 accent-[#1D4ED8] cursor-pointer"
                            />
                        </label>

                        <label className="flex items-center justify-between gap-3 p-3.5 rounded-xl border border-slate-200 bg-white cursor-pointer">
                            <div>
                                <div className="font-bold text-slate-900">Auto-pausar en Meta</div>
                                <div className="text-[11px] text-slate-500">Pausa y verifica estado real en Meta</div>
                            </div>
                            <input
                                type="checkbox"
                                checked={autoPauseEnabled}
                                onChange={(e) => setAutoPauseEnabled(e.target.checked)}
                                className="w-4 h-4 accent-rose-600 cursor-pointer"
                            />
                        </label>
                    </div>

                    <div className="rounded-xl border border-slate-200/90 p-4 space-y-3 bg-slate-50/40">
                        <div className="font-bold text-slate-800 text-[12px]">Umbrales de protección diaria</div>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                            <div>
                                <label className="block font-semibold text-slate-700 mb-1">
                                    CPL máximo permitido ($ USD)
                                </label>
                                <div className="relative">
                                    <span className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 font-bold">$</span>
                                    <input
                                        type="number"
                                        min={2}
                                        step={1}
                                        value={maxCplUsd}
                                        onChange={(e) => setMaxCplUsd(e.target.value)}
                                        className="w-full pl-6 pr-3 py-2 rounded-lg border border-slate-200 bg-white font-bold text-slate-900"
                                    />
                                </div>
                                <p className="text-[10.5px] text-slate-500 mt-1">
                                    Si hoy el costo por lead supera este valor, se detiene la campaña.
                                </p>
                            </div>

                            <div>
                                <label className="block font-semibold text-slate-700 mb-1">
                                    Gasto mínimo para evaluar CPL ($ USD)
                                </label>
                                <div className="relative">
                                    <span className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 font-bold">$</span>
                                    <input
                                        type="number"
                                        min={5}
                                        step={1}
                                        value={minSpendForCplUsd}
                                        onChange={(e) => setMinSpendForCplUsd(e.target.value)}
                                        className="w-full pl-6 pr-3 py-2 rounded-lg border border-slate-200 bg-white font-bold text-slate-900"
                                    />
                                </div>
                                <p className="text-[10.5px] text-slate-500 mt-1">
                                    Evita pausar temprano antes de acumular gasto suficiente en el día.
                                </p>
                            </div>

                            <div>
                                <label className="block font-semibold text-slate-700 mb-1">
                                    Tolerancia sobre presupuesto diario (%)
                                </label>
                                <input
                                    type="number"
                                    min={105}
                                    max={300}
                                    step={5}
                                    value={dailyTolerancePct}
                                    onChange={(e) => setDailyTolerancePct(e.target.value)}
                                    className="w-full px-3 py-2 rounded-lg border border-slate-200 bg-white font-bold text-slate-900"
                                />
                                <p className="text-[10.5px] text-slate-500 mt-1">
                                    Para $5/día al 120% (mín. +$1.50), frena si pasa de $6.50 hoy.
                                </p>
                            </div>

                            <div>
                                <label className="block font-semibold text-slate-700 mb-1">
                                    Tope diario duro por campaña (opcional)
                                </label>
                                <div className="relative">
                                    <span className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 font-bold">$</span>
                                    <input
                                        type="number"
                                        min={0}
                                        step={1}
                                        placeholder="Sin tope fijo"
                                        value={maxDailySpendUsd}
                                        onChange={(e) => setMaxDailySpendUsd(e.target.value)}
                                        className="w-full pl-6 pr-3 py-2 rounded-lg border border-slate-200 bg-white font-bold text-slate-900"
                                    />
                                </div>
                                <p className="text-[10.5px] text-slate-500 mt-1">
                                    Opcional: frena cualquier campaña si alcanza este gasto en un día.
                                </p>
                            </div>
                        </div>

                        <div className="pt-2 border-t border-slate-200/70 grid grid-cols-1 sm:grid-cols-2 gap-3 items-center">
                            <label className="flex items-center gap-2.5 cursor-pointer">
                                <input
                                    type="checkbox"
                                    checked={blockLifetimeRush}
                                    onChange={(e) => setBlockLifetimeRush(e.target.checked)}
                                    className="w-4 h-4 accent-rose-600 cursor-pointer"
                                />
                                <span className="font-semibold text-slate-800">
                                    Frenar quemado final en campañas <em>lifetime</em>
                                </span>
                            </label>
                            <div className="flex items-center gap-2">
                                <span className="text-[11px] text-slate-600 whitespace-nowrap">Tope último día:</span>
                                <div className="relative flex-1">
                                    <span className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400 font-bold">$</span>
                                    <input
                                        type="number"
                                        min={5}
                                        step={1}
                                        value={lifetimeRushCapUsd}
                                        onChange={(e) => setLifetimeRushCapUsd(e.target.value)}
                                        className="w-full pl-6 pr-2 py-1.5 rounded-lg border border-slate-200 bg-white font-bold text-slate-900"
                                    />
                                </div>
                            </div>
                        </div>

                        <div>
                            <label className="block font-semibold text-slate-700 mb-1">
                                Correo para alertas instantáneas (opcional, por defecto admin)
                            </label>
                            <input
                                type="email"
                                placeholder="ej. jimmy@ariasdefense.com"
                                value={notifyEmail}
                                onChange={(e) => setNotifyEmail(e.target.value)}
                                className="w-full px-3 py-2 rounded-lg border border-slate-200 bg-white text-slate-900"
                            />
                        </div>

                        <div>
                            <label className="block font-semibold text-slate-700 mb-1">
                                WhatsApp para alertas instantáneas (por defecto: teléfono del admin)
                            </label>
                            <div className="flex items-center gap-2">
                                <input
                                    type="tel"
                                    inputMode="tel"
                                    placeholder="ej. 50370000000"
                                    value={notifyWhatsapp}
                                    onChange={(e) => setNotifyWhatsapp(e.target.value)}
                                    data-testid="guardrail-whatsapp-input"
                                    className="flex-1 px-3 py-2 rounded-lg border border-slate-200 bg-white text-slate-900"
                                />
                                <button
                                    type="button"
                                    onClick={handleSendTest}
                                    disabled={sendingTest || !canManage}
                                    data-testid="guardrail-whatsapp-test"
                                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-bold cursor-pointer disabled:opacity-60 whitespace-nowrap"
                                >
                                    {sendingTest ? (
                                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                    ) : (
                                        <MessageCircle className="w-3.5 h-3.5" />
                                    )}
                                    Enviar prueba
                                </button>
                            </div>
                            {testOutbox && (
                                <p
                                    className={`text-[10.5px] mt-1 font-semibold ${
                                        testOutbox.status === 'sent'
                                            ? 'text-emerald-700'
                                            : testOutbox.status === 'error'
                                              ? 'text-rose-700'
                                              : 'text-slate-600'
                                    }`}
                                >
                                    Prueba a +{testOutbox.number}: {OUTBOX_STATUS_LABELS[testOutbox.status] || testOutbox.status}
                                    {testOutbox.error ? ` · ${testOutbox.error}` : ''}
                                </p>
                            )}
                        </div>
                    </div>

                    {/* Recent Guardrail Events Log */}
                    <div className="rounded-xl border border-slate-200/90 overflow-hidden">
                        <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-100 flex items-center justify-between gap-2">
                            <span className="font-bold text-slate-800">
                                Bitácora de protección y auto-pausas ({events.length})
                            </span>
                            <button
                                type="button"
                                onClick={handleCheckNow}
                                disabled={checkingNow || !canManage}
                                title={!canManage ? 'Solo administradores' : undefined}
                                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-[11px] font-semibold cursor-pointer disabled:opacity-60"
                            >
                                {checkingNow ? (
                                    <Loader2 className="w-3 h-3 animate-spin" />
                                ) : (
                                    <Play className="w-3 h-3" />
                                )}
                                Revisar campañas ahora
                            </button>
                        </div>

                        {events.length === 0 ? (
                            <div className="p-4 text-center text-slate-400 text-[11.5px]">
                                Sin incidentes registrados todavía. El monitor revisa tus campañas cada 15 minutos.
                            </div>
                        ) : (
                            <div className="divide-y divide-slate-100 max-h-48 overflow-y-auto">
                                {events.map((ev) => (
                                    <div key={ev.id} className="px-4 py-2.5 flex items-start justify-between gap-3">
                                        <div className="min-w-0 space-y-0.5">
                                            <div className="flex flex-wrap items-center gap-1.5">
                                                <AlertTriangle className="w-3.5 h-3.5 text-rose-600 shrink-0" />
                                                <span className="font-bold text-slate-900 truncate">
                                                    {ev.campaign_name}
                                                </span>
                                                <span className="px-1.5 py-0.5 rounded bg-rose-50 text-rose-700 text-[10px] font-bold">
                                                    {RULE_LABELS[ev.rule_triggered] || ev.rule_triggered}
                                                </span>
                                                {ev.action_taken === 'auto_paused' && (
                                                    <span className="px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-700 text-[10px] font-bold">
                                                        Auto-pausada ({ev.verified_meta_status || 'PAUSED'})
                                                    </span>
                                                )}
                                            </div>
                                            <p className="text-[11px] text-slate-600">
                                                {ev.details?.reason || `Hoy ${fmtUsd(ev.today_spend_usd)} · ${ev.today_leads} leads`}
                                            </p>
                                            <p className="text-[10px] text-slate-400">
                                                {new Date(ev.created_at).toLocaleString('es-SV')}
                                                {ev.notified_email ? ' · Correo enviado' : ''}
                                                {ev.notified_whatsapp ? ' · WhatsApp enviado' : ''}
                                            </p>
                                        </div>
                                        {!ev.acknowledged_at ? (
                                            <button
                                                type="button"
                                                onClick={() => handleAck(ev.id)}
                                                className="px-2 py-1 rounded-lg border border-slate-200 hover:bg-slate-50 text-[10.5px] font-semibold text-slate-600 shrink-0 cursor-pointer"
                                            >
                                                Entendido
                                            </button>
                                        ) : (
                                            <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-emerald-700 shrink-0">
                                                <CheckCircle2 className="w-3 h-3" /> Revisado
                                            </span>
                                        )}
                                    </div>
                                ))}
                            </div>
                        )}
                    </div>
                </div>

                <div className="px-5 py-3.5 border-t border-slate-100 bg-white flex items-center justify-end gap-2.5">
                    <button
                        type="button"
                        onClick={onClose}
                        className="px-4 py-2 rounded-xl border border-slate-200 text-xs font-semibold text-slate-600 hover:bg-slate-50 cursor-pointer"
                    >
                        Cancelar
                    </button>
                    <button
                        type="button"
                        onClick={handleSave}
                        disabled={saving || !canManage}
                        title={canManage ? undefined : 'Solo administradores'}
                        className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#1D4ED8] hover:bg-[#1E40AF] text-white text-xs font-bold cursor-pointer disabled:opacity-60"
                    >
                        {saving && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                        Guardar protección
                    </button>
                </div>
            </div>
        </div>
    );
}
