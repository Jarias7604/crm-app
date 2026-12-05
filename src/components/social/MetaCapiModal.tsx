import { useEffect, useState } from 'react';
import {
    AlertTriangle,
    ArrowRight,
    CheckCircle2,
    Clock,
    KeyRound,
    Loader2,
    Plus,
    Radio,
    RefreshCw,
    RotateCcw,
    Search,
    Send,
    Sparkles,
    X,
} from 'lucide-react';
import toast from 'react-hot-toast';
import {
    metaAdsService,
    type MetaCapiConfig,
    type MetaCapiDatasetOption,
    type MetaCapiEventLog,
    type MetaCapiStageMap,
} from '../../services/social/metaAdsService';
import { fmtUsd } from './campaignDisplayUtils';
import { ModernSelect } from '../ui/ModernSelect';

interface MetaCapiModalProps {
    open: boolean;
    companyId: string;
    selectedAdAccountId?: string;
    canManage?: boolean;
    onClose: () => void;
    onUpdated: () => void;
}

const DEFAULT_STAGE_MAP: MetaCapiStageMap = {
    Prospecto: { enabled: false, event_name: 'Lead', send_value: false },
    'Lead calificado': { enabled: true, event_name: 'QualifiedLead', send_value: false },
    'En seguimiento': { enabled: false, event_name: 'Contacted', send_value: false },
    Negociación: { enabled: true, event_name: 'Opportunity', send_value: false },
    Cerrado: { enabled: true, event_name: 'Converted', send_value: true },
    Cliente: { enabled: true, event_name: 'Converted', send_value: true },
    Perdido: { enabled: false, event_name: 'Disqualified', send_value: false },
    Erróneo: { enabled: true, event_name: 'Disqualified', send_value: false },
};

const STAGE_ORDER = [
    'Prospecto',
    'Lead calificado',
    'En seguimiento',
    'Negociación',
    'Cerrado',
    'Cliente',
    'Perdido',
    'Erróneo',
];

function formatTimeSv(iso?: string | null): string {
    if (!iso) return '—';
    const ts = Date.parse(iso);
    if (!Number.isFinite(ts)) return iso;
    try {
        return new Intl.DateTimeFormat('es-SV', {
            timeZone: 'America/El_Salvador',
            day: '2-digit',
            month: 'short',
            hour: '2-digit',
            minute: '2-digit',
        }).format(new Date(ts));
    } catch {
        return iso.slice(0, 16).replace('T', ' ');
    }
}

export function MetaCapiModal({
    open,
    companyId,
    selectedAdAccountId,
    canManage = true,
    onClose,
    onUpdated,
}: MetaCapiModalProps) {
    const [loading, setLoading] = useState(false);
    const [saving, setSaving] = useState(false);
    const [detecting, setDetecting] = useState(false);
    const [creatingDataset, setCreatingDataset] = useState(false);
    const [testing, setTesting] = useState(false);
    const [backfilling, setBackfilling] = useState(false);
    const [dispatching, setDispatching] = useState(false);

    const [connected, setConnected] = useState(true);
    const [adAccountId, setAdAccountId] = useState<string | null>(selectedAdAccountId || null);
    const [adAccountName, setAdAccountName] = useState<string | null>(null);
    const [effectiveCanManage, setEffectiveCanManage] = useState(canManage);

    const [datasetId, setDatasetId] = useState('');
    const [datasetName, setDatasetName] = useState('');
    const [enabled, setEnabled] = useState(false);
    const [sendMode, setSendMode] = useState<'meta_leads_only' | 'all_crm_leads'>('meta_leads_only');
    const [stageMap, setStageMap] = useState<MetaCapiStageMap>({ ...DEFAULT_STAGE_MAP });
    const [defaultCurrency, setDefaultCurrency] = useState('USD');
    const [testEventCode, setTestEventCode] = useState('');
    const [showTokenBox, setShowTokenBox] = useState(false);
    const [customTokenInput, setCustomTokenInput] = useState('');
    const [clearCustomToken, setClearCustomToken] = useState(false);
    const [hasCustomToken, setHasCustomToken] = useState(false);
    const [customTokenHint, setCustomTokenHint] = useState<string | null>(null);

    const [datasets, setDatasets] = useState<MetaCapiDatasetOption[]>([]);
    const [logs, setLogs] = useState<MetaCapiEventLog[]>([]);
    const [stats, setStats] = useState({ pending: 0, sent: 0, failed: 0, eligible_recent_leads: 0 });
    const [savedConfig, setSavedConfig] = useState<MetaCapiConfig | null>(null);
    const [lastTestResult, setLastTestResult] = useState<{
        event_id: string;
        events_received: number;
        fbtrace_id: string | null;
        used_real_lead_id: boolean;
        test_event_code: string | null;
    } | null>(null);

    const applyConfig = (cfg: MetaCapiConfig | null, fallbackMap?: MetaCapiStageMap) => {
        setSavedConfig(cfg);
        if (!cfg) {
            setDatasetId('');
            setDatasetName('');
            setEnabled(false);
            setSendMode('meta_leads_only');
            setStageMap({ ...(fallbackMap || DEFAULT_STAGE_MAP) });
            setDefaultCurrency('USD');
            setTestEventCode('');
            setHasCustomToken(false);
            setCustomTokenHint(null);
            setCustomTokenInput('');
            setClearCustomToken(false);
            return;
        }
        setDatasetId(cfg.dataset_id || '');
        setDatasetName(cfg.dataset_name || '');
        setEnabled(Boolean(cfg.enabled));
        setSendMode(cfg.send_mode === 'all_crm_leads' ? 'all_crm_leads' : 'meta_leads_only');
        setStageMap({
            ...(fallbackMap || DEFAULT_STAGE_MAP),
            ...(cfg.stage_event_map || {}),
        });
        setDefaultCurrency(cfg.default_currency || 'USD');
        setTestEventCode(cfg.test_event_code || '');
        setHasCustomToken(Boolean(cfg.has_custom_token));
        setCustomTokenHint(cfg.custom_token_hint || null);
        setCustomTokenInput('');
        setClearCustomToken(false);
    };

    const loadCapiState = async () => {
        if (!companyId) return;
        setLoading(true);
        try {
            const res = await metaAdsService.getCapiConfig(companyId, selectedAdAccountId);
            setConnected(res.connected);
            setAdAccountId(res.ad_account_id);
            setAdAccountName(res.ad_account_name || null);
            setEffectiveCanManage(typeof res.can_manage === 'boolean' ? res.can_manage : canManage);
            applyConfig(res.config, res.default_stage_map);
            setLogs(res.logs || []);
            setStats(res.stats || { pending: 0, sent: 0, failed: 0, eligible_recent_leads: 0 });
        } catch (err: any) {
            toast.error(err?.message || 'No se pudo cargar la configuración CAPI de Meta');
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        if (!open) return;
        setLastTestResult(null);
        setDatasets([]);
        loadCapiState();
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [open, companyId, selectedAdAccountId]);

    if (!open) return null;

    const handleDetectDatasets = async () => {
        if (!effectiveCanManage || detecting) return;
        setDetecting(true);
        try {
            const res = await metaAdsService.listCapiDatasets(companyId, selectedAdAccountId);
            setDatasets(res.datasets || []);
            if ((res.datasets || []).length === 0) {
                toast(
                    res.warning ||
                        'No se encontraron Pixels/Datasets en esta cuenta Meta Ads. Puedes pegar el Dataset ID manualmente desde Meta Events Manager.',
                    { icon: 'ℹ️', duration: 6000 },
                );
            } else {
                toast.success(`${res.datasets.length} Dataset(s) detectado(s) en Meta`);
            }
        } catch (err: any) {
            toast.error(err?.message || 'Error consultando Datasets en Meta');
        } finally {
            setDetecting(false);
        }
    };

    const handleCreateDataset = async () => {
        if (!effectiveCanManage || creatingDataset) return;
        setCreatingDataset(true);
        try {
            const res = await metaAdsService.createCapiDataset(companyId, {
                ad_account_id: selectedAdAccountId || adAccountId || undefined,
                name: datasetName.trim() || undefined,
            });
            if (res.dataset?.id) {
                setDatasetId(res.dataset.id);
                setDatasetName(res.dataset.name);
                setDatasets((prev) => [res.dataset, ...prev.filter((d) => d.id !== res.dataset.id)]);
                toast.success(`Dataset "${res.dataset.name}" creado en Meta (ID ${res.dataset.id})`);
            }
        } catch (err: any) {
            toast.error(err?.message || 'No se pudo crear el Dataset en Meta');
        } finally {
            setCreatingDataset(false);
        }
    };

    const handleSave = async () => {
        if (!effectiveCanManage || saving) return;
        const cleanId = datasetId.replace(/\D/g, '').trim();
        if (cleanId.length < 5) {
            toast.error('Ingresa un Dataset ID numérico válido de Meta Events Manager.');
            return;
        }
        setSaving(true);
        try {
            const res = await metaAdsService.saveCapiConfig(companyId, {
                ad_account_id: selectedAdAccountId || adAccountId || undefined,
                dataset_id: cleanId,
                dataset_name: datasetName.trim() || null,
                enabled,
                send_mode: sendMode,
                stage_event_map: stageMap,
                default_currency: defaultCurrency || 'USD',
                test_event_code: testEventCode.trim() || null,
                ...(customTokenInput.trim() ? { access_token_override: customTokenInput.trim() } : {}),
                ...(clearCustomToken ? { clear_custom_token: true } : {}),
            });
            applyConfig(res.config);
            toast.success(
                enabled
                    ? 'CAPI para CRM guardado y activo. Los cambios de etapa se enviarán automáticamente a Meta.'
                    : 'Configuración CAPI guardada (en pausa hasta que actives el switch).',
            );
            onUpdated();
        } catch (err: any) {
            toast.error(err?.message || 'No se pudo guardar la configuración CAPI');
        } finally {
            setSaving(false);
        }
    };

    const handleSendTest = async () => {
        if (!effectiveCanManage || testing) return;
        const cleanId = datasetId.replace(/\D/g, '').trim();
        if (cleanId.length < 5) {
            toast.error('Ingresa o selecciona primero tu Dataset ID.');
            return;
        }
        setTesting(true);
        setLastTestResult(null);
        try {
            const res = await metaAdsService.sendCapiTestEvent(companyId, {
                ad_account_id: selectedAdAccountId || adAccountId || undefined,
                dataset_id: cleanId,
                test_event_code: testEventCode.trim() || null,
                ...(customTokenInput.trim() ? { access_token_override: customTokenInput.trim() } : {}),
                event_name: 'QualifiedLead',
            });
            setLastTestResult({
                event_id: res.event_id,
                events_received: res.events_received,
                fbtrace_id: res.fbtrace_id,
                used_real_lead_id: res.used_real_lead_id,
                test_event_code: res.test_event_code,
            });
            toast.success(`Meta recibió el evento de prueba (${res.events_received} evento · OK)`);
            await loadCapiState();
            onUpdated();
        } catch (err: any) {
            toast.error(err?.message || 'Meta rechazó el evento de prueba');
            await loadCapiState();
        } finally {
            setTesting(false);
        }
    };

    const handleBackfill = async () => {
        if (!effectiveCanManage || backfilling) return;
        if (!savedConfig?.enabled || !savedConfig?.dataset_id) {
            toast.error('Primero activa y guarda la configuración CAPI antes de sincronizar los últimos 7 días.');
            return;
        }
        setBackfilling(true);
        try {
            const res = await metaAdsService.backfillCapiEvents(companyId, {
                ad_account_id: selectedAdAccountId || adAccountId || undefined,
                days: 7,
            });
            if (res.sent > 0) {
                toast.success(`${res.sent} evento(s) enviados a Meta CAPI correctamente`);
            } else if (res.errors?.length) {
                toast.error(res.errors[0]);
            } else {
                toast('Sin leads nuevos pendientes de enviar en los últimos 7 días.', { icon: '✅' });
            }
            await loadCapiState();
            onUpdated();
        } catch (err: any) {
            toast.error(err?.message || 'Error sincronizando leads recientes con Meta CAPI');
        } finally {
            setBackfilling(false);
        }
    };

    const handleDispatchNow = async (retryFailed: boolean) => {
        if (!effectiveCanManage || dispatching) return;
        setDispatching(true);
        try {
            const res = await metaAdsService.dispatchCapiQueueNow(companyId, {
                ad_account_id: selectedAdAccountId || adAccountId || undefined,
                retry_failed: retryFailed,
            });
            if (res.sent > 0) {
                toast.success(`${res.sent} evento(s) entregados a Meta CAPI`);
            } else if (res.errors?.length) {
                toast.error(res.errors[0]);
            } else {
                toast('Cola CAPI al día (sin eventos pendientes).', { icon: '✅' });
            }
            await loadCapiState();
            onUpdated();
        } catch (err: any) {
            toast.error(err?.message || 'Error procesando cola CAPI');
        } finally {
            setDispatching(false);
        }
    };

    const updateStageEntry = (stage: string, patch: Partial<{ enabled: boolean; event_name: string; send_value: boolean }>) => {
        setStageMap((prev) => ({
            ...prev,
            [stage]: {
                ...(prev[stage] || DEFAULT_STAGE_MAP[stage] || { enabled: false, event_name: stage, send_value: false }),
                ...patch,
            },
        }));
    };

    const stageKeys = [
        ...STAGE_ORDER,
        ...Object.keys(stageMap).filter((k) => !STAGE_ORDER.includes(k)),
    ];

    return (
        <div
            className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-slate-900/50 backdrop-blur-[2px]"
            onClick={() => !saving && onClose()}
            role="dialog"
            aria-modal="true"
            aria-label="Configurar Meta Conversions API (CAPI) para CRM"
            data-testid="meta-capi-modal"
        >
            <div
                onClick={(e) => e.stopPropagation()}
                className="w-full max-w-3xl max-h-[92vh] bg-white rounded-2xl border border-slate-200 shadow-2xl flex flex-col overflow-hidden"
            >
                {/* Header */}
                <div className="px-5 py-4 border-b border-slate-100 flex items-start justify-between gap-3 shrink-0">
                    <div className="flex items-center gap-3 min-w-0">
                        <div className="w-10 h-10 rounded-xl bg-indigo-50 border border-indigo-200/80 text-indigo-700 flex items-center justify-center shrink-0">
                            <Radio className="w-5 h-5" />
                        </div>
                        <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-2">
                                <h3 className="text-sm sm:text-base font-extrabold text-slate-900">
                                    Meta Conversions API (CAPI para CRM)
                                </h3>
                                {savedConfig?.enabled ? (
                                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10.5px] font-bold bg-emerald-100 text-emerald-800">
                                        <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                                        {savedConfig.test_event_code ? 'Activo (Modo prueba)' : 'Activo'}
                                    </span>
                                ) : (
                                    <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10.5px] font-bold bg-slate-100 text-slate-600">
                                        {savedConfig?.dataset_id ? 'En pausa' : 'Sin configurar'}
                                    </span>
                                )}
                            </div>
                            <p className="text-[11.5px] text-slate-500 truncate mt-0.5">
                                {adAccountName ? `${adAccountName} (${adAccountId})` : adAccountId || 'Cuenta Meta Ads'} · Retroalimenta leads calificados y cierres hacia Meta (sin Zapier)
                            </p>
                        </div>
                    </div>
                    <button
                        type="button"
                        onClick={onClose}
                        className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700 cursor-pointer"
                    >
                        <X className="w-4 h-4" />
                    </button>
                </div>

                {/* Body */}
                <div className="p-5 overflow-y-auto space-y-5 flex-1">
                    {loading ? (
                        <div className="py-12 flex items-center justify-center gap-2 text-xs text-slate-500">
                            <Loader2 className="w-4 h-4 animate-spin text-indigo-600" />
                            Cargando configuración CAPI de esta empresa…
                        </div>
                    ) : !connected ? (
                        <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-xs text-amber-900">
                            Conecta primero la cuenta publicitaria de Meta Ads de esta empresa en la pestaña <strong>Conexiones</strong>.
                        </div>
                    ) : (
                        <>
                            {/* SaaS Value Callout */}
                            <div className="rounded-xl bg-[#F4F7FC] border border-slate-200/80 p-3.5 flex items-start gap-2.5 text-xs text-slate-700">
                                <Sparkles className="w-4 h-4 text-[#1D4ED8] shrink-0 mt-0.5" />
                                <div className="leading-relaxed">
                                    <strong>Círculo cerrado CRM → Meta:</strong> cada vez que un lead de Meta avanza en tu embudo (Calificado, Negociación o Cerrado), el CRM envía automáticamente su <code className="px-1 py-0.5 rounded bg-white border border-slate-200 text-[10.5px]">lead_id</code> + correo/teléfono cifrados SHA-256 a tu Dataset de Meta (<code className="px-1 py-0.5 rounded bg-white border border-slate-200 text-[10.5px]">action_source: system_generated</code>). Cada empresa de tu SaaS mantiene su propio Dataset y bitácora aislados.
                                </div>
                            </div>

                            {!effectiveCanManage && (
                                <div className="rounded-xl border border-amber-200 bg-amber-50/80 px-3.5 py-2.5 text-xs text-amber-900 flex items-center gap-2">
                                    <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
                                    Solo un administrador de la empresa puede modificar la conexión CAPI o disparar envíos a Meta.
                                </div>
                            )}

                            {/* Section 1: Dataset & Activation */}
                            <div className="rounded-2xl border border-slate-200/90 p-4 space-y-4">
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                    <div>
                                        <h4 className="text-xs font-extrabold uppercase tracking-wider text-slate-800">
                                            1. Dataset de Meta Events Manager
                                        </h4>
                                        <p className="text-[11px] text-slate-500 mt-0.5">
                                            Detecta tu Dataset/Pixel automáticamente o pega el ID desde Meta Events Manager → Orígenes de datos.
                                        </p>
                                    </div>
                                    <div className="flex flex-wrap items-center gap-2">
                                        <button
                                            type="button"
                                            disabled={!effectiveCanManage || detecting}
                                            onClick={handleDetectDatasets}
                                            data-testid="capi-detect-datasets-btn"
                                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-indigo-200 bg-indigo-50/80 hover:bg-indigo-100/80 text-indigo-800 text-xs font-semibold cursor-pointer transition disabled:opacity-50"
                                        >
                                            {detecting ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Search className="w-3.5 h-3.5" />}
                                            Detectar Datasets de Meta
                                        </button>
                                        <button
                                            type="button"
                                            disabled={!effectiveCanManage || creatingDataset}
                                            onClick={handleCreateDataset}
                                            data-testid="capi-create-dataset-btn"
                                            title="Crea automáticamente un nuevo Dataset CRM en la cuenta Meta Ads de esta empresa"
                                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-emerald-200 bg-emerald-50/80 hover:bg-emerald-100/80 text-emerald-800 text-xs font-semibold cursor-pointer transition disabled:opacity-50"
                                        >
                                            {creatingDataset ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Plus className="w-3.5 h-3.5" />}
                                            Crear Dataset CRM
                                        </button>
                                    </div>
                                </div>

                                {datasets.length > 0 && (
                                    <div className="space-y-1.5">
                                        <div className="text-[10.5px] font-bold uppercase text-slate-400">
                                            Datasets encontrados (clic para seleccionar)
                                        </div>
                                        <div className="flex flex-wrap gap-2">
                                            {datasets.map((ds) => {
                                                const active = datasetId.replace(/\D/g, '') === ds.id;
                                                return (
                                                    <button
                                                        key={ds.id}
                                                        type="button"
                                                        onClick={() => {
                                                            setDatasetId(ds.id);
                                                            setDatasetName(ds.name);
                                                        }}
                                                        className={`px-3 py-2 rounded-xl border text-left text-xs transition cursor-pointer ${
                                                            active
                                                                ? 'border-[#1D4ED8] bg-blue-50 text-[#1D4ED8] ring-1 ring-blue-200'
                                                                : 'border-slate-200 bg-white hover:bg-slate-50 text-slate-800'
                                                        }`}
                                                    >
                                                        <div className="font-bold flex items-center gap-1.5">
                                                            <span>{ds.name}</span>
                                                            {ds.is_crm && (
                                                                <span className="px-1.5 py-0.2 rounded-full bg-emerald-100 text-emerald-800 text-[9.5px] font-bold">
                                                                    CRM
                                                                </span>
                                                            )}
                                                        </div>
                                                        <div className="font-mono text-[10.5px] opacity-75 mt-0.5">{ds.id}</div>
                                                    </button>
                                                );
                                            })}
                                        </div>
                                    </div>
                                )}

                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                    <label className="block space-y-1">
                                        <span className="text-[11px] font-bold text-slate-700">
                                            Dataset ID / Pixel ID <span className="text-rose-500">*</span>
                                        </span>
                                        <input
                                            type="text"
                                            value={datasetId}
                                            disabled={!effectiveCanManage}
                                            onChange={(e) => setDatasetId(e.target.value.replace(/[^\d\s]/g, ''))}
                                            placeholder="Ej. 123456789012345"
                                            data-testid="capi-dataset-id-input"
                                            className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs font-mono text-slate-900 focus:outline-none focus:border-[#1D4ED8] disabled:bg-slate-50"
                                        />
                                    </label>
                                    <label className="block space-y-1">
                                        <span className="text-[11px] font-bold text-slate-700">
                                            Nombre de referencia (opcional)
                                        </span>
                                        <input
                                            type="text"
                                            value={datasetName}
                                            disabled={!effectiveCanManage}
                                            onChange={(e) => setDatasetName(e.target.value)}
                                            placeholder="Ej. Dataset CRM Arias Group"
                                            className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs text-slate-900 focus:outline-none focus:border-[#1D4ED8] disabled:bg-slate-50"
                                        />
                                    </label>
                                </div>

                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                                    <label className="flex items-center justify-between gap-3 rounded-xl border border-slate-200/90 px-3.5 py-2.5 bg-slate-50/50 cursor-pointer">
                                        <div>
                                            <div className="text-xs font-bold text-slate-900">Activar envío automático</div>
                                            <div className="text-[10.5px] text-slate-500">
                                                Despacha cada 2 min al cambiar etapa en el CRM
                                            </div>
                                        </div>
                                        <input
                                            type="checkbox"
                                            checked={enabled}
                                            disabled={!effectiveCanManage}
                                            onChange={(e) => setEnabled(e.target.checked)}
                                            data-testid="capi-enabled-toggle"
                                            className="w-4 h-4 accent-[#1D4ED8] cursor-pointer"
                                        />
                                    </label>

                                    <div className="space-y-1">
                                        <span className="text-[11px] font-bold text-slate-700">Alcance de leads a enviar</span>
                                        <ModernSelect
                                            value={sendMode}
                                            disabled={!effectiveCanManage}
                                            onChange={(val) => setSendMode(val as 'meta_leads_only' | 'all_crm_leads')}
                                            size="sm"
                                            options={[
                                                {
                                                    value: 'meta_leads_only',
                                                    label: 'Solo leads de Meta Ads',
                                                    badge: 'Recomendado',
                                                    badgeTone: 'emerald',
                                                },
                                                {
                                                    value: 'all_crm_leads',
                                                    label: 'Todos los leads del CRM (email/tel SHA-256)',
                                                },
                                            ]}
                                        />
                                    </div>
                                </div>

                                {/* Optional dedicated Events Manager token */}
                                <div className="border-t border-slate-100 pt-3">
                                    <button
                                        type="button"
                                        onClick={() => setShowTokenBox((s) => !s)}
                                        className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-slate-600 hover:text-slate-900 cursor-pointer"
                                    >
                                        <KeyRound className="w-3.5 h-3.5 text-slate-400" />
                                        <span>
                                            {hasCustomToken && !clearCustomToken
                                                ? `Usando token dedicado de Events Manager (${customTokenHint || 'guardado'})`
                                                : 'Token de acceso: reutilizando token conectado de Meta Ads (clic para usar token dedicado opcional)'}
                                        </span>
                                    </button>
                                    {showTokenBox && (
                                        <div className="mt-2.5 p-3 rounded-xl bg-slate-50 border border-slate-200/80 space-y-2">
                                            <p className="text-[11px] text-slate-600">
                                                Opcional: si generaste un <strong>Token de API de conversiones</strong> en Meta Events Manager → Configuración, pégalo aquí. Se guarda cifrado en servidor y nunca se muestra al navegador.
                                            </p>
                                            <div className="flex flex-wrap items-center gap-2">
                                                <input
                                                    type="password"
                                                    value={customTokenInput}
                                                    disabled={!effectiveCanManage}
                                                    onChange={(e) => {
                                                        setCustomTokenInput(e.target.value);
                                                        if (e.target.value) setClearCustomToken(false);
                                                    }}
                                                    placeholder={hasCustomToken ? 'Pegar nuevo token para reemplazar…' : 'EAAG... (opcional)'}
                                                    className="flex-1 min-w-[200px] px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-mono"
                                                />
                                                {hasCustomToken && (
                                                    <button
                                                        type="button"
                                                        disabled={!effectiveCanManage}
                                                        onClick={() => {
                                                            setClearCustomToken((c) => !c);
                                                            setCustomTokenInput('');
                                                        }}
                                                        className={`px-2.5 py-1.5 rounded-lg border text-[11px] font-semibold cursor-pointer ${
                                                            clearCustomToken
                                                                ? 'border-rose-300 bg-rose-50 text-rose-700'
                                                                : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-100'
                                                        }`}
                                                    >
                                                        {clearCustomToken ? 'Se quitará al guardar' : 'Volver al token Meta Ads'}
                                                    </button>
                                                )}
                                            </div>
                                        </div>
                                    )}
                                </div>
                            </div>

                            {/* Section 2: CRM Stage -> Meta Event Mapping */}
                            <div className="rounded-2xl border border-slate-200/90 p-4 space-y-3">
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                    <div>
                                        <h4 className="text-xs font-extrabold uppercase tracking-wider text-slate-800">
                                            2. Etapas del CRM → Eventos en Meta
                                        </h4>
                                        <p className="text-[11px] text-slate-500 mt-0.5">
                                            Elige qué cambios de etapa entrenan al algoritmo de Meta. Cerrado y Cliente comparten <code className="text-[10.5px]">Converted</code> sin duplicarse.
                                        </p>
                                    </div>
                                    <button
                                        type="button"
                                        disabled={!effectiveCanManage}
                                        onClick={() => setStageMap({ ...DEFAULT_STAGE_MAP })}
                                        className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#1D4ED8] hover:underline cursor-pointer disabled:opacity-50"
                                    >
                                        <RotateCcw className="w-3 h-3" />
                                        Restaurar recomendados
                                    </button>
                                </div>

                                <div className="overflow-x-auto">
                                    <table className="w-full text-xs">
                                        <thead>
                                            <tr className="border-b border-slate-100 text-[10.5px] uppercase text-slate-400">
                                                <th className="py-2 pr-2 text-left">Enviar</th>
                                                <th className="py-2 px-2 text-left">Etapa CRM</th>
                                                <th className="py-2 px-2 text-left">Evento en Meta</th>
                                                <th className="py-2 pl-2 text-right">Monto USD</th>
                                            </tr>
                                        </thead>
                                        <tbody className="divide-y divide-slate-100">
                                            {stageKeys.map((stage) => {
                                                const entry = stageMap[stage] || {
                                                    enabled: false,
                                                    event_name: stage,
                                                    send_value: false,
                                                };
                                                return (
                                                    <tr key={stage} className={entry.enabled ? 'bg-white' : 'bg-slate-50/40 text-slate-400'}>
                                                        <td className="py-2 pr-2">
                                                            <input
                                                                type="checkbox"
                                                                checked={Boolean(entry.enabled)}
                                                                disabled={!effectiveCanManage}
                                                                onChange={(e) => updateStageEntry(stage, { enabled: e.target.checked })}
                                                                className="w-4 h-4 accent-[#1D4ED8] cursor-pointer"
                                                            />
                                                        </td>
                                                        <td className="py-2 px-2 font-semibold text-slate-800 whitespace-nowrap">
                                                            <span className="inline-flex items-center gap-1.5">
                                                                {stage}
                                                                <ArrowRight className="w-3 h-3 text-slate-300" />
                                                            </span>
                                                        </td>
                                                        <td className="py-2 px-2">
                                                            <input
                                                                type="text"
                                                                value={entry.event_name}
                                                                disabled={!effectiveCanManage || !entry.enabled}
                                                                onChange={(e) => updateStageEntry(stage, { event_name: e.target.value })}
                                                                className="w-full max-w-[200px] px-2.5 py-1 rounded-lg border border-slate-200 text-xs font-mono text-slate-800 disabled:bg-slate-50 disabled:text-slate-400"
                                                            />
                                                        </td>
                                                        <td className="py-2 pl-2 text-right">
                                                            <input
                                                                type="checkbox"
                                                                checked={Boolean(entry.send_value)}
                                                                disabled={!effectiveCanManage || !entry.enabled}
                                                                onChange={(e) => updateStageEntry(stage, { send_value: e.target.checked })}
                                                                title="Enviar monto real de cierre en USD junto al evento"
                                                                className="w-4 h-4 accent-emerald-600 cursor-pointer"
                                                            />
                                                        </td>
                                                    </tr>
                                                );
                                            })}
                                        </tbody>
                                    </table>
                                </div>
                            </div>

                            {/* Section 3: Live Test & Backfill */}
                            <div className="rounded-2xl border border-slate-200/90 p-4 space-y-3">
                                <h4 className="text-xs font-extrabold uppercase tracking-wider text-slate-800">
                                    3. Prueba en vivo y sincronización
                                </h4>
                                <div className="flex flex-wrap items-end gap-2.5">
                                    <label className="block space-y-1 flex-1 min-w-[200px]">
                                        <span className="text-[11px] font-bold text-slate-600">
                                            Código de evento de prueba (opcional · Meta Events Manager → Probar eventos)
                                        </span>
                                        <input
                                            type="text"
                                            value={testEventCode}
                                            disabled={!effectiveCanManage}
                                            onChange={(e) => setTestEventCode(e.target.value.replace(/[^a-zA-Z0-9_-]/g, ''))}
                                            placeholder="Ej. TEST12345 (déjalo vacío en producción)"
                                            className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs font-mono text-slate-900"
                                        />
                                    </label>
                                    <button
                                        type="button"
                                        disabled={!effectiveCanManage || testing || !datasetId.replace(/\D/g, '')}
                                        onClick={handleSendTest}
                                        data-testid="capi-send-test-btn"
                                        className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-bold text-slate-800 cursor-pointer disabled:opacity-50"
                                    >
                                        {testing ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-3.5 h-3.5 text-[#1D4ED8]" />}
                                        Enviar prueba a Meta
                                    </button>
                                </div>

                                {lastTestResult && (
                                    <div className="rounded-xl bg-emerald-50 border border-emerald-200 px-3.5 py-2.5 text-xs text-emerald-900 flex flex-wrap items-center justify-between gap-2">
                                        <div className="flex items-center gap-2">
                                            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                                            <span>
                                                <strong>Meta confirmó recepción:</strong> {lastTestResult.events_received} evento ·{' '}
                                                {lastTestResult.used_real_lead_id ? 'usó lead_id real de Meta' : 'usó payload sintético de prueba'}
                                                {lastTestResult.fbtrace_id ? ` · fbtrace ${lastTestResult.fbtrace_id.slice(0, 14)}` : ''}
                                            </span>
                                        </div>
                                        {lastTestResult.test_event_code && (
                                            <span className="font-mono text-[10.5px] px-2 py-0.5 rounded bg-white border border-emerald-200">
                                                {lastTestResult.test_event_code}
                                            </span>
                                        )}
                                    </div>
                                )}

                                <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-slate-100">
                                    <div className="text-[11px] text-slate-500">
                                        Leads Meta recientes (7 días): <strong className="text-slate-800">{stats.eligible_recent_leads}</strong>
                                        {savedConfig?.last_event_sent_at && (
                                            <> · Último envío: <strong className="text-slate-800">{formatTimeSv(savedConfig.last_event_sent_at)}</strong></>
                                        )}
                                    </div>
                                    <div className="flex flex-wrap items-center gap-2">
                                        <button
                                            type="button"
                                            disabled={!effectiveCanManage || backfilling || !savedConfig?.enabled}
                                            onClick={handleBackfill}
                                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-emerald-200 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 text-xs font-semibold cursor-pointer disabled:opacity-50"
                                        >
                                            {backfilling ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <RefreshCw className="w-3.5 h-3.5" />}
                                            Enviar leads últimos 7d
                                        </button>
                                        {(stats.pending > 0 || stats.failed > 0) && (
                                            <button
                                                type="button"
                                                disabled={!effectiveCanManage || dispatching}
                                                onClick={() => handleDispatchNow(stats.failed > 0)}
                                                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold cursor-pointer disabled:opacity-50"
                                            >
                                                {dispatching ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Clock className="w-3.5 h-3.5" />}
                                                {stats.failed > 0 ? `Reintentar fallidos (${stats.failed})` : `Procesar cola (${stats.pending})`}
                                            </button>
                                        )}
                                    </div>
                                </div>

                                {savedConfig?.last_error && (
                                    <div className="rounded-xl bg-rose-50 border border-rose-200 px-3 py-2 text-[11px] text-rose-800">
                                        <strong>Último error reportado por Meta:</strong> {savedConfig.last_error}
                                    </div>
                                )}
                            </div>

                            {/* Section 4: Delivery Audit Log */}
                            <div className="rounded-2xl border border-slate-200/90 overflow-hidden">
                                <div className="px-4 py-3 bg-slate-50/80 border-b border-slate-100 flex flex-wrap items-center justify-between gap-2">
                                    <h4 className="text-xs font-extrabold uppercase tracking-wider text-slate-700">
                                        4. Bitácora de eventos CAPI ({logs.length})
                                    </h4>
                                    <div className="flex items-center gap-2 text-[11px] font-semibold">
                                        <span className="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800">
                                            {savedConfig?.events_sent_count ?? stats.sent} enviados
                                        </span>
                                        {stats.pending > 0 && (
                                            <span className="px-2 py-0.5 rounded-full bg-amber-100 text-amber-800">
                                                {stats.pending} en cola
                                            </span>
                                        )}
                                        {stats.failed > 0 && (
                                            <span className="px-2 py-0.5 rounded-full bg-rose-100 text-rose-800">
                                                {stats.failed} error
                                            </span>
                                        )}
                                    </div>
                                </div>
                                {logs.length === 0 ? (
                                    <div className="px-4 py-6 text-center text-xs text-slate-400">
                                        Aún no se han enviado eventos CAPI para esta empresa. Configura el Dataset ID y haz una prueba arriba.
                                    </div>
                                ) : (
                                    <div className="overflow-x-auto max-h-56">
                                        <table className="w-full text-[11px]">
                                            <thead>
                                                <tr className="border-b border-slate-100 text-[10px] uppercase text-slate-400 bg-white sticky top-0">
                                                    <th className="py-2 px-3 text-left">Fecha</th>
                                                    <th className="py-2 px-3 text-left">Lead</th>
                                                    <th className="py-2 px-3 text-left">Etapa → Evento</th>
                                                    <th className="py-2 px-3 text-left">Match</th>
                                                    <th className="py-2 px-3 text-right">Estado</th>
                                                </tr>
                                            </thead>
                                            <tbody className="divide-y divide-slate-100">
                                                {logs.slice(0, 20).map((log) => (
                                                    <tr key={log.id} className="hover:bg-slate-50/70">
                                                        <td className="py-2 px-3 whitespace-nowrap text-slate-500">
                                                            {formatTimeSv(log.sent_at || log.created_at)}
                                                        </td>
                                                        <td className="py-2 px-3 font-semibold text-slate-800 max-w-[160px] truncate">
                                                            {log.lead_name || 'Lead CRM'}
                                                            {log.event_value ? (
                                                                <span className="ml-1 text-emerald-700 font-bold">
                                                                    ({fmtUsd(log.event_value)})
                                                                </span>
                                                            ) : null}
                                                        </td>
                                                        <td className="py-2 px-3 whitespace-nowrap">
                                                            <span className="text-slate-600">{log.crm_status}</span>
                                                            <span className="mx-1 text-slate-300">→</span>
                                                            <span className="font-mono font-bold text-indigo-700">{log.meta_event_name}</span>
                                                            {log.is_test && (
                                                                <span className="ml-1 px-1.5 py-0.2 rounded bg-slate-100 text-slate-500 text-[9.5px] font-bold">
                                                                    TEST
                                                                </span>
                                                            )}
                                                        </td>
                                                        <td className="py-2 px-3 whitespace-nowrap">
                                                            <div className="flex items-center gap-1">
                                                                {(log.meta_leadgen_id || log.payload_summary?.has_lead_id) && (
                                                                    <span className="px-1.5 py-0.2 rounded bg-blue-50 text-[#1D4ED8] text-[9.5px] font-bold">
                                                                        lead_id
                                                                    </span>
                                                                )}
                                                                {log.payload_summary?.has_email && (
                                                                    <span className="px-1.5 py-0.2 rounded bg-slate-100 text-slate-600 text-[9.5px] font-semibold">
                                                                        email
                                                                    </span>
                                                                )}
                                                                {log.payload_summary?.has_phone && (
                                                                    <span className="px-1.5 py-0.2 rounded bg-slate-100 text-slate-600 text-[9.5px] font-semibold">
                                                                        tel
                                                                    </span>
                                                                )}
                                                            </div>
                                                        </td>
                                                        <td className="py-2 px-3 text-right whitespace-nowrap">
                                                            {log.status === 'sent' ? (
                                                                <span
                                                                    title={log.meta_fbtrace_id ? `fbtrace_id: ${log.meta_fbtrace_id}` : 'Recibido por Meta'}
                                                                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 text-[10px] font-bold"
                                                                >
                                                                    <CheckCircle2 className="w-3 h-3" />
                                                                    Enviado
                                                                </span>
                                                            ) : log.status === 'pending' ? (
                                                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 text-[10px] font-bold">
                                                                    <Clock className="w-3 h-3" />
                                                                    En cola
                                                                </span>
                                                            ) : (
                                                                <span
                                                                    title={log.error_message || 'Error al enviar'}
                                                                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-rose-100 text-rose-800 text-[10px] font-bold"
                                                                >
                                                                    <AlertTriangle className="w-3 h-3" />
                                                                    {log.status === 'skipped' ? 'Omitido' : 'Error'}
                                                                </span>
                                                            )}
                                                        </td>
                                                    </tr>
                                                ))}
                                            </tbody>
                                        </table>
                                    </div>
                                )}
                            </div>
                        </>
                    )}
                </div>

                {/* Footer */}
                <div className="px-5 py-3.5 border-t border-slate-100 bg-slate-50/70 flex items-center justify-between gap-3 shrink-0">
                    <button
                        type="button"
                        onClick={onClose}
                        className="px-4 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 cursor-pointer"
                    >
                        Cerrar
                    </button>
                    <button
                        type="button"
                        disabled={!effectiveCanManage || saving || loading || !connected}
                        onClick={handleSave}
                        data-testid="capi-save-btn"
                        className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#1D4ED8] hover:bg-[#1E40AF] text-white text-xs font-bold cursor-pointer shadow-2xs transition disabled:opacity-50"
                    >
                        {saving && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                        Guardar configuración CAPI
                    </button>
                </div>
            </div>
        </div>
    );
}
