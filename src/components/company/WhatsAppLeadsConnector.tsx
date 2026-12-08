import React, { useEffect, useState, useCallback } from 'react';
import {
    MessageSquare,
    QrCode,
    ShieldCheck,
    CheckCircle2,
    AlertCircle,
    Copy,
    Check,
    RefreshCw,
    Wifi,
    Sparkles,
    Target,
    Bot,
    ExternalLink,
    Phone,
    Link2,
    LogOut,
    SlidersHorizontal,
    Loader2,
} from 'lucide-react';
import toast from 'react-hot-toast';
import { useTranslation } from 'react-i18next';
import { supabase } from '../../services/supabase';
import WhatsAppEmbeddedConnect from '../marketing/WhatsAppEmbeddedConnect';
import { SecurityHelpTip } from '../ui/SecurityHelpTip';

interface Props {
    companyId: string;
    hasChatLicense?: boolean;
}

type CaptureMode = 'leads_only' | 'leads_and_chat' | 'leads_and_ai';
type ConnectionMethod = 'qr' | 'meta';

const WEBHOOK_URL = 'https://mtxqqamitglhehaktgxm.supabase.co/functions/v1/meta-webhook';
const VERIFY_TOKEN = 'crm_secure_verify';

export const WhatsAppLeadsConnector: React.FC<Props> = ({ companyId, hasChatLicense = false }) => {
    const { i18n } = useTranslation();
    const isEn = i18n.language?.startsWith('en');
    const txt = (es: string, en: string) => (isEn ? en : es);

    const [method, setMethod] = useState<ConnectionMethod>('qr');
    const [captureMode, setCaptureMode] = useState<CaptureMode>('leads_only');
    const [allowedCountriesInput, setAllowedCountriesInput] = useState('');
    const [blockGroups, setBlockGroups] = useState(true);
    const [savingMode, setSavingMode] = useState(false);

    // ── QR Multi-Tenant state ─────────────────────────────────────────────────
    const [qrLoading, setQrLoading] = useState(true);
    const [qrServerReady, setQrServerReady] = useState<boolean>(false);
    const [qrStatus, setQrStatus] = useState<'disconnected' | 'connecting' | 'open' | 'error'>('disconnected');
    const [qrBase64, setQrBase64] = useState<string | null>(null);
    const [qrPhone, setQrPhone] = useState<string | null>(null);
    const [qrActionLoading, setQrActionLoading] = useState(false);
    const [qrErrorMsg, setQrErrorMsg] = useState<string | null>(null);

    // ── Meta Official Cloud API state ─────────────────────────────────────────
    const [metaSubMode, setMetaSubMode] = useState<'embedded' | 'manual'>('embedded');
    const [metaConnected, setMetaConnected] = useState(false);
    const [metaForm, setMetaForm] = useState({
        token: '',
        phoneNumberId: '',
        wabaId: '',
        phone: '',
        metaAppSecret: '',
    });
    const [metaVerifyState, setMetaVerifyState] = useState<'idle' | 'loading' | 'ok' | 'error'>('idle');
    const [metaVerifyMsg, setMetaVerifyMsg] = useState('');
    const [savingMeta, setSavingMeta] = useState(false);

    // ── Facebook wa.me Link Generator state ───────────────────────────────────
    const [fbLinkPhone, setFbLinkPhone] = useState('');
    const [fbLinkText, setFbLinkText] = useState(
        isEn
            ? 'Hi! I saw your Facebook ad and would like more information.'
            : '¡Hola! Vi su publicación en Facebook y me gustaría más información.'
    );
    const [copiedKey, setCopiedKey] = useState<string | null>(null);

    const copyText = (val: string, key: string) => {
        navigator.clipboard.writeText(val);
        setCopiedKey(key);
        toast.success(txt('Copiado al portapapeles', 'Copied to clipboard'));
        setTimeout(() => setCopiedKey(null), 2000);
    };

    const callQrGateway = useCallback(
        async (action: string, extraBody: Record<string, any> = {}) => {
            const { data: { session } } = await supabase.auth.getSession();
            if (!session?.access_token) throw new Error(txt('Sesión expirada', 'Session expired'));
            const res = await fetch(`${import.meta.env.VITE_SUPABASE_URL}/functions/v1/whatsapp-tenant-qr`, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    Authorization: `Bearer ${session.access_token}`,
                    apikey: import.meta.env.VITE_SUPABASE_ANON_KEY,
                },
                body: JSON.stringify({ action, company_id: companyId, ...extraBody }),
            });
            const data = await res.json().catch(() => ({}));
            return { ok: res.ok && data?.ok !== false, status: res.status, data };
        },
        [companyId]
    );

    const loadAllState = useCallback(async () => {
        if (!companyId) return;
        setQrLoading(true);
        try {
            const [{ data: metaInteg }, qrRes] = await Promise.all([
                supabase
                    .from('marketing_integrations')
                    .select('id, settings, is_active')
                    .eq('company_id', companyId)
                    .eq('provider', 'whatsapp')
                    .maybeSingle(),
                callQrGateway('status').catch(() => ({ ok: false, data: { qr_server_ready: false } })),
            ]);

            if (metaInteg?.settings) {
                const s = metaInteg.settings as Record<string, any>;
                const hasCreds = Boolean(s.token && s.phoneNumberId && metaInteg.is_active);
                setMetaConnected(hasCreds);
                setMetaForm({
                    token: s.token || '',
                    phoneNumberId: s.phoneNumberId || '',
                    wabaId: s.wabaId || '',
                    phone: s.phone || '',
                    metaAppSecret: s.metaAppSecret || '',
                });
                if (s.captureMode) setCaptureMode(s.captureMode as CaptureMode);
                if (Array.isArray(s.allowedCountryCodes) && s.allowedCountryCodes.length > 0) {
                    setAllowedCountriesInput(s.allowedCountryCodes.join(', '));
                }
                if (s.phone && !fbLinkPhone) setFbLinkPhone(s.phone);
                if (hasCreds) setMethod('meta');
            }

            if (qrRes?.data) {
                setQrServerReady(Boolean(qrRes.data.qr_server_ready));
                const inst = qrRes.data.instance;
                if (inst) {
                    setQrStatus(inst.connection_status || 'disconnected');
                    setQrBase64(inst.qr_base64 || null);
                    setQrPhone(inst.connected_phone || null);
                    if (inst.capture_mode) setCaptureMode(inst.capture_mode as CaptureMode);
                    if (inst.lead_intake_filters?.block_groups !== undefined) {
                        setBlockGroups(Boolean(inst.lead_intake_filters.block_groups));
                    }
                    if (Array.isArray(inst.lead_intake_filters?.allowed_country_codes) && inst.lead_intake_filters.allowed_country_codes.length > 0) {
                        setAllowedCountriesInput(inst.lead_intake_filters.allowed_country_codes.join(', '));
                    }
                    if (inst.connected_phone) setFbLinkPhone(inst.connected_phone);
                    if (inst.connection_status === 'open') setMethod('qr');
                }
            }
        } catch (err) {
            console.error('[WhatsAppLeadsConnector] load error:', err);
        } finally {
            setQrLoading(false);
        }
    }, [companyId, callQrGateway]);

    useEffect(() => {
        loadAllState();
    }, [loadAllState]);

    const parseCountryCodes = () =>
        allowedCountriesInput
            .split(/[\s,;]+/)
            .map((x) => x.replace(/\D/g, ''))
            .filter(Boolean);

    const handleSaveCaptureMode = async (nextMode: CaptureMode) => {
        setCaptureMode(nextMode);
        setSavingMode(true);
        try {
            const codes = parseCountryCodes();
            // 1. Update QR tenant instance config (if table/function available)
            await callQrGateway('update_config', {
                capture_mode: nextMode,
                lead_intake_filters: {
                    accept_all_inbound: true,
                    block_groups: blockGroups,
                    allowed_country_codes: codes,
                    auto_assign_mode: 'unassigned',
                },
            }).catch(() => null);

            // 2. Sync captureMode into marketing_integrations (Meta Cloud API) if exists
            const { data: existing } = await supabase
                .from('marketing_integrations')
                .select('id, settings')
                .eq('company_id', companyId)
                .eq('provider', 'whatsapp')
                .maybeSingle();

            if (existing) {
                await supabase
                    .from('marketing_integrations')
                    .update({
                        settings: {
                            ...(existing.settings || {}),
                            captureMode: nextMode,
                            allowedCountryCodes: codes,
                        },
                    })
                    .eq('id', existing.id);
            }

            toast.success(txt('Modo de captura guardado', 'Capture mode saved'));
        } catch (err: any) {
            toast.error(err?.message || txt('Error al guardar configuración', 'Error saving configuration'));
        } finally {
            setSavingMode(false);
        }
    };

    const handleGenerateQr = async () => {
        setQrActionLoading(true);
        setQrErrorMsg(null);
        try {
            const res = await callQrGateway('create_or_connect', { capture_mode: captureMode });
            if (!res.ok) {
                setQrErrorMsg(res.data?.error || txt('No se pudo generar el QR', 'Could not generate QR code'));
                return;
            }
            setQrStatus(res.data.connection_status || 'connecting');
            setQrBase64(res.data.qr_base64 || null);
            if (res.data.connection_status === 'open') {
                toast.success(txt('¡WhatsApp conectado y recibiendo leads!', 'WhatsApp connected and receiving leads!'));
            } else {
                toast.success(txt('Código QR generado — escanéalo desde tu WhatsApp', 'QR generated — scan it from WhatsApp'));
            }
        } catch (err: any) {
            setQrErrorMsg(err?.message || txt('Error conectando servicio QR', 'Error connecting QR service'));
        } finally {
            setQrActionLoading(false);
        }
    };

    const handleDisconnectQr = async () => {
        setQrActionLoading(true);
        try {
            await callQrGateway('disconnect');
            setQrStatus('disconnected');
            setQrBase64(null);
            setQrPhone(null);
            toast.success(txt('Sesión WhatsApp QR desconectada', 'WhatsApp QR disconnected'));
        } catch (err: any) {
            toast.error(err?.message || txt('Error al desconectar', 'Error disconnecting'));
        } finally {
            setQrActionLoading(false);
        }
    };

    const handleVerifyMeta = async () => {
        if (!metaForm.token.trim() || !metaForm.phoneNumberId.trim()) {
            toast.error(txt('Ingresa el Token y Phone Number ID primero', 'Enter Token and Phone Number ID first'));
            return;
        }
        setMetaVerifyState('loading');
        setMetaVerifyMsg('');
        try {
            const res = await fetch(
                `https://graph.facebook.com/v22.0/${encodeURIComponent(metaForm.phoneNumberId.trim())}?fields=display_phone_number,verified_name,status,quality_rating`,
                { headers: { Authorization: `Bearer ${metaForm.token.trim()}` } }
            );
            const data = await res.json();
            if (data.error) {
                setMetaVerifyState('error');
                setMetaVerifyMsg(`Error ${data.error.code}: ${data.error.message}`);
            } else {
                setMetaVerifyState('ok');
                setMetaVerifyMsg(`${data.display_phone_number} — ${data.verified_name} (${data.status})`);
                if (data.display_phone_number) {
                    setMetaForm((f) => ({ ...f, phone: data.display_phone_number }));
                    setFbLinkPhone(data.display_phone_number);
                }
            }
        } catch {
            setMetaVerifyState('error');
            setMetaVerifyMsg(txt('No se pudo conectar con Meta Graph API.', 'Could not reach Meta Graph API.'));
        }
    };

    const saveMetaSettings = async (payload: {
        token: string;
        phoneNumberId: string;
        wabaId: string;
        phone: string;
        metaAppSecret?: string;
    }) => {
        setSavingMeta(true);
        try {
            const codes = parseCountryCodes();
            const settings = {
                token: payload.token.trim(),
                phoneNumberId: payload.phoneNumberId.trim(),
                wabaId: payload.wabaId.trim(),
                phone: payload.phone.trim(),
                ...(payload.metaAppSecret?.trim() ? { metaAppSecret: payload.metaAppSecret.trim() } : {}),
                captureMode,
                allowedCountryCodes: codes,
            };

            const { data: existing } = await supabase
                .from('marketing_integrations')
                .select('id')
                .eq('company_id', companyId)
                .eq('provider', 'whatsapp')
                .maybeSingle();

            if (existing) {
                const { error } = await supabase
                    .from('marketing_integrations')
                    .update({ settings, is_active: true })
                    .eq('id', existing.id);
                if (error) throw error;
            } else {
                const { error } = await supabase
                    .from('marketing_integrations')
                    .insert({
                        company_id: companyId,
                        provider: 'whatsapp',
                        name: 'WhatsApp Official Cloud API',
                        settings,
                        is_active: true,
                    });
                if (error) throw error;
            }

            setMetaConnected(true);
            if (payload.phone) setFbLinkPhone(payload.phone);
            toast.success(txt('¡WhatsApp oficial vinculado! Tus leads llegarán automáticamente.', 'Official WhatsApp linked! Leads will arrive automatically.'));
        } catch (err: any) {
            toast.error(err?.message || txt('Error guardando integración WhatsApp', 'Error saving WhatsApp integration'));
        } finally {
            setSavingMeta(false);
        }
    };

    const normalizedFbDigits = fbLinkPhone.replace(/\D/g, '');
    const generatedWaLink = normalizedFbDigits
        ? `https://wa.me/${normalizedFbDigits}?text=${encodeURIComponent(fbLinkText.trim())}`
        : '';

    const isAnyConnected = qrStatus === 'open' || metaConnected;

    const qrImgSrc = qrBase64
        ? qrBase64.startsWith('data:')
            ? qrBase64
            : `data:image/png;base64,${qrBase64}`
        : null;

    return (
        <div className="space-y-6 animate-in slide-in-from-bottom-4 duration-500">
            {/* ── HERO STATUS BANNER ─────────────────────────────────────────────── */}
            <div className="bg-white rounded-3xl border border-slate-200/80 shadow-sm p-6 md:p-8 relative">
                <div className="absolute inset-0 overflow-hidden rounded-3xl pointer-events-none">
                    <div className="absolute top-0 right-0 w-64 h-64 bg-[#4449AA]/5 rounded-full blur-3xl -mr-16 -mt-16" />
                </div>
                <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 relative z-10">
                    <div className="flex items-start gap-4">
                        <div className="w-14 h-14 rounded-2xl bg-gradient-to-br from-[#4449AA] to-indigo-600 text-white flex items-center justify-center shadow-lg shadow-[#4449AA]/20 shrink-0">
                            <MessageSquare className="w-7 h-7" />
                        </div>
                        <div>
                            <div className="flex flex-wrap items-center gap-2">
                                <h2 className="text-xl font-black text-slate-900 tracking-tight">
                                    {txt('WhatsApp & Facebook → Leads Automáticos', 'WhatsApp & Facebook → Automatic Leads')}
                                </h2>
                                <SecurityHelpTip
                                    align="left"
                                    title={txt('¿Cómo funciona este módulo?', 'How does this module work?')}
                                    text={txt(
                                        'Conecta el WhatsApp de tu empresa para que cada interesado que escriba desde Facebook, Instagram o tu sitio web se registre automáticamente como prospecto en el módulo de Leads.',
                                        'Connect your company WhatsApp so every prospect messaging from Facebook, Instagram, or your website is automatically created in the Leads module.'
                                    )}
                                    bullets={[
                                        txt('No necesitas contratar el módulo de Chat para capturar Leads.', 'You do not need the Chat module to capture Leads.'),
                                        txt('Cada empresa tiene su propia conexión 100% aislada.', 'Every company operates on its own isolated connection.'),
                                    ]}
                                />
                                <span
                                    className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] font-black uppercase tracking-wider border ${
                                        isAnyConnected
                                            ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                            : 'bg-slate-100 text-slate-600 border-slate-200'
                                    }`}
                                >
                                    {isAnyConnected ? (
                                        <>
                                            <CheckCircle2 className="w-3.5 h-3.5" />
                                            {txt('Conectado y recibiendo leads', 'Connected & capturing leads')}
                                        </>
                                    ) : (
                                        <>
                                            <AlertCircle className="w-3.5 h-3.5" />
                                            {txt('Pendiente de vincular', 'Not connected yet')}
                                        </>
                                    )}
                                </span>
                            </div>
                            <p className="text-sm text-slate-500 mt-1 max-w-2xl">
                                {txt(
                                    'Vincula tu número de WhatsApp en menos de 1 minuto. Cada persona que haga clic desde Facebook o te escriba entra automáticamente al módulo de Leads con su mensaje inicial.',
                                    'Connect your WhatsApp number in under 1 minute. Every prospect clicking from Facebook or messaging you automatically enters the Leads module with their first message.'
                                )}
                            </p>
                        </div>
                    </div>
                </div>

                {/* ── STEP 1: OPERATION MODE (DYNAMIC LEADS-ONLY vs CHAT vs AI) ───── */}
                <div className="mt-7 pt-6 border-t border-slate-100">
                    <div className="flex items-center justify-between gap-2 mb-3">
                        <div className="flex items-center gap-2">
                            <span className="w-6 h-6 rounded-full bg-[#4449AA] text-white text-xs font-black flex items-center justify-center">
                                1
                            </span>
                            <h3 className="text-sm font-black text-slate-900 uppercase tracking-wider">
                                {txt('Elige cómo trabajará tu equipo', 'Choose how your team will operate')}
                            </h3>
                            <SecurityHelpTip
                                align="left"
                                title={txt('Modo de operación de WhatsApp', 'WhatsApp Operation Mode')}
                                text={txt(
                                    'Define qué hace el CRM cuando llega un mensaje nuevo. Puedes cambiar de modo en cualquier momento sin desconectar tu número.',
                                    'Defines what the CRM does when a new message arrives. You can switch modes anytime without disconnecting your number.'
                                )}
                            />
                        </div>
                        {savingMode && (
                            <span className="text-xs text-[#4449AA] font-bold flex items-center gap-1">
                                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                {txt('Guardando…', 'Saving…')}
                            </span>
                        )}
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                        {[
                            {
                                id: 'leads_only' as CaptureMode,
                                icon: Target,
                                badge: txt('Más fácil · Sin Chat', 'Easiest · No Chat'),
                                title: txt('Solo Captura a Leads', 'Leads Capture Only'),
                                desc: txt(
                                    'Crea el Lead automático con su primer mensaje y origen de Facebook. Cero respuestas automáticas de IA; tu equipo hace seguimiento directo.',
                                    'Auto-creates the Lead with their first message & Facebook source. Zero AI auto-replies; your team follows up directly.'
                                ),
                                helpTitle: txt('Solo Captura a Leads', 'Leads Capture Only'),
                                helpText: txt(
                                    'Recomendado si tu equipo comercial contesta por teléfono o desde el celular de la empresa. El CRM guarda el contacto, su primer mensaje y el anuncio de origen, pero nunca envía mensajes automáticos.',
                                    'Recommended when your sales team replies by phone or mobile WhatsApp. The CRM stores the contact, first message, and source ad without sending automated replies.'
                                ),
                                disabled: false,
                            },
                            {
                                id: 'leads_and_chat' as CaptureMode,
                                icon: MessageSquare,
                                badge: hasChatLicense ? txt('Módulo Chat Activo', 'Chat Active') : txt('Requiere add-on Chat', 'Requires Chat add-on'),
                                title: txt('Leads + Chat del Equipo', 'Leads + Team Chat'),
                                desc: txt(
                                    'Crea el Lead y permite responder conversaciones de WhatsApp desde el CRM cuando tu empresa activa el módulo Chat.',
                                    'Creates the Lead and lets your team reply inside CRM Chat when enabled in your company license.'
                                ),
                                helpTitle: txt('Leads + Chat Multiusuario', 'Leads + Multi-Agent Team Chat'),
                                helpText: txt(
                                    'Además de registrar el Lead, varios vendedores pueden responder las conversaciones desde la bandeja centralizada del CRM según sus Roles y Permisos.',
                                    'In addition to creating the Lead, multiple reps can reply from the centralized CRM inbox according to their Roles & Permissions.'
                                ),
                                disabled: !hasChatLicense,
                            },
                            {
                                id: 'leads_and_ai' as CaptureMode,
                                icon: Bot,
                                badge: txt('Automatizado 24/7', 'Automated 24/7'),
                                title: txt('Leads + Asistente IA', 'Leads + AI Assistant'),
                                desc: txt(
                                    'Crea el Lead y activa calificación automática por WhatsApp con el agente IA de tu empresa.',
                                    'Creates the Lead and enables automated WhatsApp qualification using your company AI agent.'
                                ),
                                helpTitle: txt('Calificación Automática con IA', 'Automated AI Qualification'),
                                helpText: txt(
                                    'Tu agente de inteligencia artificial responde al instante 24/7, pregunta datos clave al prospecto y lo pasa calificado a tu equipo de ventas.',
                                    'Your AI agent responds immediately 24/7, gathers key qualification answers, and hands ready-to-buy leads to your sales reps.'
                                ),
                                disabled: !hasChatLicense,
                            },
                        ].map((opt) => {
                            const Icon = opt.icon;
                            const active = captureMode === opt.id;
                            return (
                                <div
                                    key={opt.id}
                                    role="button"
                                    tabIndex={opt.disabled ? -1 : 0}
                                    aria-disabled={opt.disabled}
                                    onClick={() => !opt.disabled && handleSaveCaptureMode(opt.id)}
                                    onKeyDown={(e) => {
                                        if (!opt.disabled && (e.key === 'Enter' || e.key === ' ')) {
                                            e.preventDefault();
                                            handleSaveCaptureMode(opt.id);
                                        }
                                    }}
                                    className={`text-left p-4 rounded-2xl border-2 transition-all ${
                                        active
                                            ? 'border-[#4449AA] bg-[#4449AA]/[0.04] shadow-sm cursor-pointer'
                                            : opt.disabled
                                                ? 'border-slate-100 bg-slate-50/70 opacity-65 cursor-not-allowed'
                                                : 'border-slate-200/80 hover:border-slate-300 bg-white cursor-pointer'
                                    }`}
                                >
                                    <div className="flex items-center justify-between gap-2 mb-2">
                                        <div
                                            className={`w-9 h-9 rounded-xl flex items-center justify-center ${
                                                active ? 'bg-[#4449AA] text-white' : 'bg-slate-100 text-slate-600'
                                            }`}
                                        >
                                            <Icon className="w-4 h-4" />
                                        </div>
                                        <div className="flex items-center gap-1.5">
                                            <span
                                                className={`text-[10px] font-black px-2.5 py-0.5 rounded-full uppercase tracking-wider ${
                                                    active
                                                        ? 'bg-[#4449AA] text-white'
                                                        : 'bg-slate-100 text-slate-500'
                                                }`}
                                            >
                                                {opt.badge}
                                            </span>
                                            <SecurityHelpTip align="right" title={opt.helpTitle} text={opt.helpText} />
                                        </div>
                                    </div>
                                    <p className="text-sm font-black text-slate-900">{opt.title}</p>
                                    <p className="text-xs text-slate-500 mt-1 leading-relaxed">{opt.desc}</p>
                                </div>
                            );
                        })}
                    </div>
                </div>
            </div>

            {/* ── STEP 2: TWO SIMPLE CONNECTION METHODS ─────────────────────────── */}
            <div className="bg-white rounded-3xl border border-slate-200/80 shadow-sm p-6 md:p-8 space-y-6">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                    <div className="flex items-center gap-2">
                        <span className="w-6 h-6 rounded-full bg-[#4449AA] text-white text-xs font-black flex items-center justify-center">
                            2
                        </span>
                        <div>
                            <div className="flex items-center gap-1.5">
                                <h3 className="text-sm font-black text-slate-900 uppercase tracking-wider">
                                    {txt('Elige tu método de conexión', 'Choose your connection method')}
                                </h3>
                                <SecurityHelpTip
                                    align="left"
                                    title={txt('¿QR Rápido o Meta Oficial?', 'Quick QR or Official Meta?')}
                                    text={txt(
                                        'Ambos crean exactamente los mismos Leads en el CRM. Elige el que mejor se adapte al volumen de tu empresa:',
                                        'Both create the exact same Leads in the CRM. Choose whichever best fits your company volume:'
                                    )}
                                    bullets={[
                                        txt('QR Rápido (15 seg): igual que WhatsApp Web, sin trámites en Meta Business.', 'Quick QR (15s): works like WhatsApp Web, no Meta Business setup required.'),
                                        txt('Meta Oficial 1-Clic: API oficial con 0% riesgo de bloqueo y lectura exacta de anuncios Facebook Ads.', 'Official Meta 1-Click: official API with 0% ban risk and exact Facebook Ad attribution.'),
                                    ]}
                                />
                            </div>
                            <p className="text-xs text-slate-500">
                                {txt(
                                    'Ambos alimentan exactamente el mismo módulo de Leads. Puedes cambiar de QR a Meta Oficial en cualquier momento.',
                                    'Both feed the exact same Leads module. You can switch from QR to Official Meta at any time.'
                                )}
                            </p>
                        </div>
                    </div>

                    <div className="inline-flex p-1 bg-slate-100 rounded-2xl shrink-0">
                        <button
                            type="button"
                            onClick={() => setMethod('qr')}
                            className={`px-4 py-2 rounded-xl text-xs font-black transition-all flex items-center gap-2 cursor-pointer ${
                                method === 'qr'
                                    ? 'bg-white text-[#4449AA] shadow-sm'
                                    : 'text-slate-500 hover:text-slate-800'
                            }`}
                        >
                            <QrCode className="w-4 h-4" />
                            {txt('QR Rápido (15 seg)', 'Quick QR (15s)')}
                        </button>
                        <button
                            type="button"
                            onClick={() => setMethod('meta')}
                            className={`px-4 py-2 rounded-xl text-xs font-black transition-all flex items-center gap-2 cursor-pointer ${
                                method === 'meta'
                                    ? 'bg-white text-emerald-700 shadow-sm'
                                    : 'text-slate-500 hover:text-slate-800'
                            }`}
                        >
                            <ShieldCheck className="w-4 h-4" />
                            {txt('Meta Oficial 1-Clic', 'Official Meta 1-Click')}
                        </button>
                    </div>
                </div>

                {/* ── METHOD A: ISOLATED MULTI-TENANT QR ───────────────────────── */}
                {method === 'qr' && (
                    <div className="grid grid-cols-1 lg:grid-cols-5 gap-6 items-start">
                        <div className="lg:col-span-3 space-y-4">
                            <div className="rounded-2xl border border-slate-200 bg-slate-50/60 p-5 space-y-4">
                                <div className="flex items-center justify-between">
                                    <div>
                                        <div className="flex items-center gap-1.5">
                                            <span className="text-[10px] font-black uppercase tracking-widest text-[#4449AA]">
                                                {txt('Conexión Multi-Empresa Aislada', 'Isolated Multi-Tenant Connection')}
                                            </span>
                                            <SecurityHelpTip
                                                align="left"
                                                title={txt('Sesión privada por empresa', 'Private Per-Company Session')}
                                                text={txt(
                                                    'Cada empresa cliente obtiene su propia sesión independiente. Tus mensajes y prospectos jamás se mezclan con los de otras cuentas del CRM.',
                                                    'Each company gets its own isolated session. Your messages and leads are never mixed with other CRM accounts.'
                                                )}
                                            />
                                        </div>
                                        <h4 className="text-base font-black text-slate-900 mt-0.5">
                                            {txt('Escanea el QR con tu celular WhatsApp', 'Scan the QR with your WhatsApp phone')}
                                        </h4>
                                    </div>
                                    <span
                                        className={`px-3 py-1 rounded-full text-[11px] font-black ${
                                            qrStatus === 'open'
                                                ? 'bg-emerald-100 text-emerald-700'
                                                : qrStatus === 'connecting'
                                                    ? 'bg-amber-100 text-amber-700'
                                                    : 'bg-slate-200 text-slate-600'
                                        }`}
                                    >
                                        {qrStatus === 'open'
                                            ? txt('● En línea', '● Online')
                                            : qrStatus === 'connecting'
                                                ? txt('Esperando QR…', 'Awaiting scan…')
                                                : txt('Desconectado', 'Disconnected')}
                                    </span>
                                </div>

                                {qrLoading ? (
                                    <div className="py-10 flex items-center justify-center gap-2 text-slate-400 text-sm">
                                        <Loader2 className="w-5 h-5 animate-spin text-[#4449AA]" />
                                        {txt('Verificando estado de tu instancia…', 'Checking your instance status…')}
                                    </div>
                                ) : qrStatus === 'open' ? (
                                    <div className="bg-emerald-50 border border-emerald-200 rounded-2xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                                        <div className="flex items-center gap-3">
                                            <div className="w-12 h-12 rounded-2xl bg-emerald-500 text-white flex items-center justify-center">
                                                <CheckCircle2 className="w-6 h-6" />
                                            </div>
                                            <div>
                                                <p className="text-sm font-black text-emerald-950">
                                                    {txt('WhatsApp vinculado y escuchando leads', 'WhatsApp linked & capturing leads')}
                                                </p>
                                                <p className="text-xs text-emerald-700 font-medium">
                                                    {qrPhone || txt('Número activo en esta empresa', 'Active number for this company')}
                                                </p>
                                            </div>
                                        </div>
                                        <button
                                            type="button"
                                            onClick={handleDisconnectQr}
                                            disabled={qrActionLoading}
                                            className="px-4 py-2 rounded-xl bg-white border border-rose-200 text-rose-600 hover:bg-rose-50 text-xs font-black flex items-center gap-1.5"
                                        >
                                            <LogOut className="w-3.5 h-3.5" />
                                            {txt('Desconectar', 'Disconnect')}
                                        </button>
                                    </div>
                                ) : (
                                    <div className="space-y-4">
                                        {qrImgSrc ? (
                                            <div className="bg-white border border-slate-200 rounded-2xl p-5 text-center space-y-3">
                                                <img
                                                    src={qrImgSrc}
                                                    alt="WhatsApp QR"
                                                    className="w-52 h-52 mx-auto rounded-xl border border-slate-100 p-2 bg-white object-contain"
                                                />
                                                <p className="text-xs text-slate-600 font-medium">
                                                    {txt(
                                                        'Abre WhatsApp → Dispositivos vinculados → Vincular dispositivo y apunta tu cámara aquí.',
                                                        'Open WhatsApp → Linked devices → Link a device and scan this code.'
                                                    )}
                                                </p>
                                            </div>
                                        ) : null}

                                        {qrErrorMsg && (
                                            <div className="p-4 rounded-2xl bg-amber-50 border border-amber-200 text-xs text-amber-900 leading-relaxed flex items-start gap-2.5">
                                                <AlertCircle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                                                <div>
                                                    <p className="font-bold">{qrErrorMsg}</p>
                                                    <button
                                                        type="button"
                                                        onClick={() => setMethod('meta')}
                                                        className="mt-2 inline-flex items-center gap-1 text-[#4449AA] font-black underline"
                                                    >
                                                        {txt('Cambiar a Meta Oficial (Cloud API) →', 'Switch to Official Meta (Cloud API) →')}
                                                    </button>
                                                </div>
                                            </div>
                                        )}

                                        {!qrServerReady && !qrErrorMsg && (
                                            <div className="p-4 rounded-2xl bg-indigo-50/70 border border-indigo-200 text-xs text-indigo-950 leading-relaxed">
                                                <p className="font-black">
                                                    {txt('Servidor QR Multi-Empresa listo para activar', 'Multi-Tenant QR Server ready to activate')}
                                                </p>
                                                <p className="mt-1 text-indigo-800/80">
                                                    {txt(
                                                        'Para activar escaneo QR en clientes externos sin tocar la línea principal, configura SAAS_EVOLUTION_API_URL y SAAS_EVOLUTION_API_KEY en Supabase Secrets, o usa la pestaña Meta Oficial 1-Clic ahora mismo.',
                                                        'To enable QR scanning for external tenants on an isolated server, set SAAS_EVOLUTION_API_URL and SAAS_EVOLUTION_API_KEY in Supabase Secrets, or use the Official Meta 1-Click tab right now.'
                                                    )}
                                                </p>
                                            </div>
                                        )}

                                        <div className="flex flex-wrap gap-3">
                                            <button
                                                type="button"
                                                onClick={handleGenerateQr}
                                                disabled={qrActionLoading}
                                                className="px-6 py-3 rounded-2xl bg-[#4449AA] hover:bg-[#373c96] text-white font-black text-xs uppercase tracking-wider shadow-lg shadow-[#4449AA]/20 flex items-center gap-2 disabled:opacity-50"
                                            >
                                                {qrActionLoading ? (
                                                    <Loader2 className="w-4 h-4 animate-spin" />
                                                ) : (
                                                    <QrCode className="w-4 h-4" />
                                                )}
                                                {qrImgSrc
                                                    ? txt('Generar nuevo QR', 'Refresh QR code')
                                                    : txt('Generar Código QR ahora', 'Generate QR code now')}
                                            </button>
                                            <button
                                                type="button"
                                                onClick={loadAllState}
                                                className="px-4 py-3 rounded-2xl bg-white border border-slate-200 hover:bg-slate-50 text-slate-700 font-bold text-xs flex items-center gap-1.5"
                                            >
                                                <RefreshCw className="w-3.5 h-3.5" />
                                                {txt('Actualizar estado', 'Refresh status')}
                                            </button>
                                        </div>
                                    </div>
                                )}
                            </div>
                        </div>

                        {/* 3 Baby-Simple Steps Guide */}
                        <div className="lg:col-span-2 rounded-2xl border border-slate-200/80 bg-white p-5 space-y-4">
                            <h4 className="text-xs font-black uppercase tracking-widest text-slate-400">
                                {txt('Paso a paso en 15 segundos', '15-second step-by-step')}
                            </h4>
                            {[
                                {
                                    n: '1',
                                    t: txt('Presiona "Generar Código QR"', 'Click "Generate QR code"'),
                                    d: txt('Se crea una sesión privada exclusiva para tu empresa.', 'Creates a private session exclusive to your company.'),
                                },
                                {
                                    n: '2',
                                    t: txt('Escanea desde tu WhatsApp', 'Scan from WhatsApp'),
                                    d: txt('En tu celular abre WhatsApp → Dispositivos vinculados → Vincular.', 'On your phone open WhatsApp → Linked devices → Link.'),
                                },
                                {
                                    n: '3',
                                    t: txt('¡Listo! Tus leads entran solos', 'Done! Leads arrive automatically'),
                                    d: txt('Sigues contestando en tu celular y el CRM crea cada Lead en /leads.', 'Keep replying on your phone while the CRM creates every Lead in /leads.'),
                                },
                            ].map((s) => (
                                <div key={s.n} className="flex items-start gap-3">
                                    <div className="w-7 h-7 rounded-xl bg-[#4449AA]/10 text-[#4449AA] font-black text-xs flex items-center justify-center shrink-0">
                                        {s.n}
                                    </div>
                                    <div>
                                        <p className="text-xs font-black text-slate-900">{s.t}</p>
                                        <p className="text-[11px] text-slate-500 mt-0.5 leading-relaxed">{s.d}</p>
                                    </div>
                                </div>
                            ))}
                        </div>
                    </div>
                )}

                {/* ── METHOD B: OFFICIAL META CLOUD API (1-CLICK + MANUAL) ──────── */}
                {method === 'meta' && (
                    <div className="space-y-5">
                        <div className="flex flex-wrap items-center justify-between gap-3 bg-emerald-50/70 border border-emerald-200 rounded-2xl p-4">
                            <div className="flex items-center gap-2.5 flex-1 min-w-[240px]">
                                <ShieldCheck className="w-5 h-5 text-emerald-600 shrink-0" />
                                <p className="text-xs text-emerald-900 font-semibold">
                                    {txt(
                                        'API Oficial de Meta (Coexistence): 0% riesgo de baneo, captura automáticamente el anuncio exacto de Facebook (Click-to-WhatsApp) y escala sin límite.',
                                        'Official Meta API (Coexistence): 0% ban risk, captures exact Facebook Ad attribution (Click-to-WhatsApp), and scales infinitely.'
                                    )}
                                </p>
                                <SecurityHelpTip
                                    align="center"
                                    title={txt('¿Qué es WhatsApp Coexistence?', 'What is WhatsApp Coexistence?')}
                                    text={txt(
                                        'Es una función oficial de Meta que permite usar tu número en la API Oficial para capturar Leads en el CRM sin perder tu aplicación WhatsApp Business en el teléfono.',
                                        'An official Meta feature allowing your number to run on the Official Cloud API for CRM Lead capture while keeping the WhatsApp Business app active on your phone.'
                                    )}
                                />
                            </div>
                            <div className="inline-flex bg-white rounded-xl p-1 border border-emerald-200">
                                <button
                                    type="button"
                                    onClick={() => setMetaSubMode('embedded')}
                                    className={`px-3 py-1.5 rounded-lg text-[11px] font-black ${
                                        metaSubMode === 'embedded' ? 'bg-emerald-600 text-white' : 'text-slate-600'
                                    }`}
                                >
                                    {txt('1-Clic Facebook', '1-Click Facebook')}
                                </button>
                                <button
                                    type="button"
                                    onClick={() => setMetaSubMode('manual')}
                                    className={`px-3 py-1.5 rounded-lg text-[11px] font-black ${
                                        metaSubMode === 'manual' ? 'bg-[#0f172a] text-white' : 'text-slate-600'
                                    }`}
                                >
                                    {txt('Manual / App propia', 'Manual / Own App')}
                                </button>
                            </div>
                        </div>

                        {metaSubMode === 'embedded' ? (
                            <div className="max-w-lg mx-auto">
                                <WhatsAppEmbeddedConnect
                                    companyId={companyId}
                                    onSuccess={(data) => saveMetaSettings(data)}
                                    onSwitchManual={() => setMetaSubMode('manual')}
                                />
                            </div>
                        ) : (
                            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
                                <div className="space-y-4">
                                    <div>
                                        <label className="flex items-center gap-1.5 text-xs font-black text-slate-700 mb-1.5">
                                            Access Token (System User · Meta Business)
                                            <SecurityHelpTip
                                                align="left"
                                                title={txt('¿Dónde obtengo el Access Token?', 'Where do I get the Access Token?')}
                                                text={txt(
                                                    'Ve a Meta Business Suite → Configuración del negocio → Usuarios del sistema → Crear usuario Administrador → Generar token con permisos whatsapp_business_messaging y whatsapp_business_management.',
                                                    'Go to Meta Business Suite → Business Settings → System Users → Create Admin user → Generate token with whatsapp_business_messaging and whatsapp_business_management scopes.'
                                                )}
                                            />
                                        </label>
                                        <input
                                            type="password"
                                            value={metaForm.token}
                                            onChange={(e) => {
                                                setMetaForm({ ...metaForm, token: e.target.value });
                                                setMetaVerifyState('idle');
                                            }}
                                            placeholder="EAA..."
                                            className="w-full px-4 py-3 rounded-xl bg-slate-50 border border-slate-200 text-xs font-mono focus:border-[#4449AA] focus:bg-white outline-none"
                                        />
                                    </div>
                                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                        <div>
                                            <label className="flex items-center gap-1.5 text-xs font-black text-slate-700 mb-1.5">
                                                Phone Number ID *
                                                <SecurityHelpTip
                                                    align="left"
                                                    title={txt('¿Dónde está el Phone Number ID?', 'Where is the Phone Number ID?')}
                                                    text={txt(
                                                        'En developers.facebook.com → Tu App → WhatsApp → Configuración de la API. Aparece justo debajo del número seleccionado.',
                                                        'In developers.facebook.com → Your App → WhatsApp → API Setup. Displayed directly below your selected phone number.'
                                                    )}
                                                />
                                            </label>
                                            <input
                                                type="text"
                                                value={metaForm.phoneNumberId}
                                                onChange={(e) => {
                                                    setMetaForm({ ...metaForm, phoneNumberId: e.target.value });
                                                    setMetaVerifyState('idle');
                                                }}
                                                placeholder="1128590870346279"
                                                className="w-full px-4 py-3 rounded-xl bg-slate-50 border border-slate-200 text-xs font-mono focus:border-[#4449AA] focus:bg-white outline-none"
                                            />
                                        </div>
                                        <div>
                                            <label className="flex items-center gap-1.5 text-xs font-black text-slate-700 mb-1.5">
                                                WABA ID ({txt('opcional', 'optional')})
                                                <SecurityHelpTip
                                                    align="right"
                                                    title={txt('¿Qué es el WABA ID?', 'What is the WABA ID?')}
                                                    text={txt(
                                                        'Es el identificador de tu Cuenta de WhatsApp Business (WhatsApp Business Account ID). Aparece al lado del Phone Number ID en Meta Developers.',
                                                        'Your WhatsApp Business Account ID. Listed right next to the Phone Number ID in Meta Developers.'
                                                    )}
                                                />
                                            </label>
                                            <input
                                                type="text"
                                                value={metaForm.wabaId}
                                                onChange={(e) => setMetaForm({ ...metaForm, wabaId: e.target.value })}
                                                placeholder="2058962911293336"
                                                className="w-full px-4 py-3 rounded-xl bg-slate-50 border border-slate-200 text-xs font-mono focus:border-[#4449AA] focus:bg-white outline-none"
                                            />
                                        </div>
                                    </div>
                                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                        <div>
                                            <label className="flex items-center gap-1.5 text-xs font-black text-slate-700 mb-1.5">
                                                {txt('Número WhatsApp visible', 'Display WhatsApp Number')}
                                                <SecurityHelpTip
                                                    align="left"
                                                    title={txt('Número visible con código de país', 'Display Number with Country Code')}
                                                    text={txt(
                                                        'Se usa para identificar tu línea en pantalla y prellenar automáticamente tu enlace wa.me en el Paso 3.',
                                                        'Used to display your line in the CRM and auto-fill your wa.me link in Step 3.'
                                                    )}
                                                />
                                            </label>
                                            <input
                                                type="text"
                                                value={metaForm.phone}
                                                onChange={(e) => setMetaForm({ ...metaForm, phone: e.target.value })}
                                                placeholder="+503 7000-0000"
                                                className="w-full px-4 py-3 rounded-xl bg-slate-50 border border-slate-200 text-xs font-mono focus:border-[#4449AA] focus:bg-white outline-none"
                                            />
                                        </div>
                                        <div>
                                            <label className="flex items-center gap-1.5 text-xs font-black text-slate-700 mb-1.5">
                                                Meta App Secret ({txt('si usas tu propia App', 'if using own Meta App')})
                                                <SecurityHelpTip
                                                    align="right"
                                                    title={txt('Firma de seguridad HMAC (App propia)', 'HMAC Security Signature (Own App)')}
                                                    text={txt(
                                                        'Solo necesario si conectas tu propia App de Meta Developers. Lo encuentras en Configuración de la App → Básica → Clave secreta de la App.',
                                                        'Only needed if using your own Meta Developers App. Found under App Settings → Basic → App Secret.'
                                                    )}
                                                />
                                            </label>
                                            <input
                                                type="password"
                                                value={metaForm.metaAppSecret}
                                                onChange={(e) => setMetaForm({ ...metaForm, metaAppSecret: e.target.value })}
                                                placeholder={txt('Clave secreta de tu App Meta', 'Your Meta App Secret')}
                                                className="w-full px-4 py-3 rounded-xl bg-slate-50 border border-slate-200 text-xs font-mono focus:border-[#4449AA] focus:bg-white outline-none"
                                            />
                                        </div>
                                    </div>

                                    {metaVerifyState !== 'idle' && metaVerifyMsg && (
                                        <div
                                            className={`px-4 py-3 rounded-xl text-xs font-bold border flex items-center gap-2 ${
                                                metaVerifyState === 'ok'
                                                    ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                                    : 'bg-rose-50 text-rose-700 border-rose-200'
                                            }`}
                                        >
                                            {metaVerifyState === 'ok' ? (
                                                <CheckCircle2 className="w-4 h-4 shrink-0" />
                                            ) : (
                                                <AlertCircle className="w-4 h-4 shrink-0" />
                                            )}
                                            <span>{metaVerifyMsg}</span>
                                        </div>
                                    )}

                                    <div className="flex flex-wrap gap-3 pt-1">
                                        <button
                                            type="button"
                                            onClick={handleVerifyMeta}
                                            disabled={metaVerifyState === 'loading'}
                                            className="px-4 py-3 rounded-xl border border-indigo-200 bg-indigo-50 text-[#4449AA] hover:bg-indigo-100 text-xs font-black flex items-center gap-2"
                                        >
                                            {metaVerifyState === 'loading' ? (
                                                <Loader2 className="w-4 h-4 animate-spin" />
                                            ) : (
                                                <Wifi className="w-4 h-4" />
                                            )}
                                            {txt('Probar Conexión', 'Test Connection')}
                                        </button>
                                        <button
                                            type="button"
                                            disabled={savingMeta || !metaForm.token || !metaForm.phoneNumberId}
                                            onClick={() => saveMetaSettings(metaForm)}
                                            className="flex-1 px-5 py-3 rounded-xl bg-[#0f172a] hover:bg-black text-white text-xs font-black uppercase tracking-wider disabled:opacity-50"
                                        >
                                            {savingMeta ? txt('Guardando…', 'Saving…') : txt('Guardar y Activar', 'Save & Activate')}
                                        </button>
                                    </div>
                                </div>

                                {/* Webhook Copy Box */}
                                <div className="rounded-2xl border border-slate-200 bg-slate-50 p-5 space-y-4">
                                    <div className="flex items-center justify-between gap-2">
                                        <h4 className="text-xs font-black uppercase tracking-widest text-slate-500">
                                            {txt('Datos para Webhook en Meta Developers', 'Webhook settings for Meta Developers')}
                                        </h4>
                                        <SecurityHelpTip
                                            align="right"
                                            title={txt('¿Para qué sirve el Webhook?', 'What is the Webhook for?')}
                                            text={txt(
                                                'Es la dirección donde Meta avisa en tiempo real al CRM cada vez que un cliente te envía un mensaje por WhatsApp.',
                                                'The endpoint where Meta notifies the CRM in real time whenever a prospect sends you a WhatsApp message.'
                                            )}
                                            bullets={[
                                                txt('Copia Callback URL y Verify Token.', 'Copy the Callback URL and Verify Token.'),
                                                txt('Pégalos en Meta Developers → WhatsApp → Webhook.', 'Paste them in Meta Developers → WhatsApp → Webhook.'),
                                                txt('Suscribe el campo "messages".', 'Subscribe to the "messages" field.'),
                                            ]}
                                        />
                                    </div>
                                    <div className="space-y-3">
                                        <div className="bg-white border border-slate-200 rounded-xl p-3 flex items-center justify-between gap-2">
                                            <div className="min-w-0">
                                                <p className="text-[10px] font-black text-slate-400 uppercase">Callback URL</p>
                                                <p className="text-[11px] font-mono text-slate-800 break-all">{WEBHOOK_URL}</p>
                                            </div>
                                            <button
                                                type="button"
                                                onClick={() => copyText(WEBHOOK_URL, 'webhook')}
                                                className="p-2 rounded-lg hover:bg-slate-100 text-slate-500 shrink-0"
                                            >
                                                {copiedKey === 'webhook' ? <Check className="w-4 h-4 text-emerald-600" /> : <Copy className="w-4 h-4" />}
                                            </button>
                                        </div>
                                        <div className="bg-white border border-slate-200 rounded-xl p-3 flex items-center justify-between gap-2">
                                            <div>
                                                <p className="text-[10px] font-black text-slate-400 uppercase">Verify Token</p>
                                                <p className="text-xs font-mono text-slate-800">{VERIFY_TOKEN}</p>
                                            </div>
                                            <button
                                                type="button"
                                                onClick={() => copyText(VERIFY_TOKEN, 'verify')}
                                                className="p-2 rounded-lg hover:bg-slate-100 text-slate-500 shrink-0"
                                            >
                                                {copiedKey === 'verify' ? <Check className="w-4 h-4 text-emerald-600" /> : <Copy className="w-4 h-4" />}
                                            </button>
                                        </div>
                                    </div>
                                    <p className="text-[11px] text-slate-500 leading-relaxed">
                                        {txt(
                                            'En Meta Developers → WhatsApp → Configuración → Webhook, pega estos datos, suscribe el campo "messages" y pega tu App Secret a la izquierda.',
                                            'In Meta Developers → WhatsApp → Configuration → Webhook, paste these values, subscribe to "messages", and enter your App Secret on the left.'
                                        )}
                                    </p>
                                </div>
                            </div>
                        )}
                    </div>
                )}

                {/* ── OPTIONAL FILTERS ─────────────────────────────────────────── */}
                <div className="pt-4 border-t border-slate-100 flex flex-col md:flex-row md:items-end justify-between gap-4">
                    <div className="flex-1 max-w-md">
                        <label className="flex items-center gap-1.5 text-xs font-black text-slate-700 mb-1.5">
                            <SlidersHorizontal className="w-3.5 h-3.5 text-[#4449AA]" />
                            {txt('Filtro opcional por código de país (vacío = acepta todos)', 'Optional country-code filter (empty = accept all)')}
                            <SecurityHelpTip
                                align="left"
                                title={txt('Filtro geográfico de prospectos', 'Geographic Lead Filter')}
                                text={txt(
                                    'Si tu empresa solo vende en ciertos países, escribe sus códigos telefónicos separados por coma (ej. 503, 502, 1). Déjalo vacío para aceptar mensajes de cualquier país.',
                                    'If your business only serves specific countries, enter their dialing codes separated by commas (e.g. 503, 502, 1). Leave blank to accept prospects worldwide.'
                                )}
                            />
                        </label>
                        <input
                            type="text"
                            value={allowedCountriesInput}
                            onChange={(e) => setAllowedCountriesInput(e.target.value)}
                            placeholder="Ej: 503, 502, 1"
                            className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 border border-slate-200 text-xs font-mono focus:border-[#4449AA] focus:bg-white outline-none"
                        />
                    </div>
                    <button
                        type="button"
                        onClick={() => handleSaveCaptureMode(captureMode)}
                        disabled={savingMode}
                        className="px-4 py-2.5 rounded-xl bg-slate-900 hover:bg-black text-white text-xs font-black"
                    >
                        {txt('Guardar filtros', 'Save filters')}
                    </button>
                </div>
            </div>

            {/* ── STEP 3: READY-TO-USE FACEBOOK / WHATSAPP LINK GENERATOR ───────── */}
            <div className="bg-white rounded-3xl border border-slate-200/80 shadow-sm p-6 md:p-8 space-y-4">
                <div className="flex items-center gap-2">
                    <span className="w-6 h-6 rounded-full bg-emerald-600 text-white text-xs font-black flex items-center justify-center">
                        3
                    </span>
                    <div>
                        <div className="flex items-center gap-1.5">
                            <h3 className="text-sm font-black text-slate-900 uppercase tracking-wider">
                                {txt('Enlace listo para tu Página o Anuncio de Facebook', 'Ready-to-use Link for your Facebook Page or Ad')}
                            </h3>
                            <SecurityHelpTip
                                align="left"
                                title={txt('¿Dónde pegar este enlace?', 'Where should I paste this link?')}
                                text={txt(
                                    'Pégalo en el botón principal de tu Página de Facebook, en tu biografía de Instagram o en el botón de tus anuncios. Al hacer clic, el interesado abre WhatsApp con el mensaje prellenado y entra automático a Leads.',
                                    'Paste it into your Facebook Page CTA button, Instagram bio, or Ad link. Clicking opens WhatsApp with the prefilled message and automatically logs the Lead.'
                                )}
                            />
                        </div>
                        <p className="text-xs text-slate-500">
                            {txt(
                                'Copia este enlace y pégalo en tu botón de Facebook, biografía o anuncio. Cuando alguien haga clic y escriba, aparecerá automáticamente en Leads.',
                                'Copy this link and paste it into your Facebook button, bio, or ad. When someone clicks and sends a message, they appear automatically in Leads.'
                            )}
                        </p>
                    </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div>
                        <label className="block text-xs font-bold text-slate-600 mb-1.5 flex items-center gap-1">
                            <Phone className="w-3.5 h-3.5" />
                            {txt('Número de WhatsApp (con código de país)', 'WhatsApp Number (with country code)')}
                        </label>
                        <input
                            type="text"
                            value={fbLinkPhone}
                            onChange={(e) => setFbLinkPhone(e.target.value)}
                            placeholder="+503 7000-0000"
                            className="w-full px-4 py-2.5 rounded-xl bg-slate-50 border border-slate-200 text-xs font-mono focus:border-[#4449AA] focus:bg-white outline-none"
                        />
                    </div>
                    <div>
                        <label className="text-xs font-bold text-slate-600 mb-1.5 flex items-center gap-1.5">
                            <Sparkles className="w-3.5 h-3.5" />
                            {txt('Mensaje prellenado del prospecto', 'Prefilled prospect message')}
                            <SecurityHelpTip
                                align="right"
                                title={txt('Texto inicial automático', 'Automatic Prefilled Text')}
                                text={txt(
                                    'Aparece ya escrito en el WhatsApp del interesado cuando toca tu enlace. Personalízalo por campaña para identificar de inmediato qué producto preguntó.',
                                    'Pre-populates the prospect’s WhatsApp input box when they click your link. Customize per campaign to immediately identify what they inquired about.'
                                )}
                            />
                        </label>
                        <input
                            type="text"
                            value={fbLinkText}
                            onChange={(e) => setFbLinkText(e.target.value)}
                            className="w-full px-4 py-2.5 rounded-xl bg-slate-50 border border-slate-200 text-xs focus:border-[#4449AA] focus:bg-white outline-none"
                        />
                    </div>
                </div>

                {generatedWaLink && (
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-emerald-50 border border-emerald-200 rounded-2xl px-4 py-3">
                        <div className="flex items-center gap-2.5 min-w-0">
                            <Link2 className="w-4 h-4 text-emerald-700 shrink-0" />
                            <p className="text-xs font-mono text-emerald-950 truncate">{generatedWaLink}</p>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                            <button
                                type="button"
                                onClick={() => copyText(generatedWaLink, 'wame')}
                                className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-black flex items-center gap-1.5"
                            >
                                {copiedKey === 'wame' ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                                {txt('Copiar enlace', 'Copy link')}
                            </button>
                            <a
                                href={generatedWaLink}
                                target="_blank"
                                rel="noreferrer"
                                className="p-2 rounded-xl bg-white border border-emerald-200 text-emerald-700 hover:bg-emerald-100"
                                title={txt('Probar enlace', 'Test link')}
                            >
                                <ExternalLink className="w-4 h-4" />
                            </a>
                        </div>
                    </div>
                )}
            </div>
        </div>
    );
};
