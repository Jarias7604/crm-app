import { useState, useRef, useEffect, useCallback, useMemo } from 'react';
import { createPortal } from 'react-dom';
import { X, Plus, Building2, Phone, MapPin, DollarSign, Globe, UserCheck, StickyNote, ChevronDown, CheckCircle, Mail, Clock, Box, ShieldAlert, AlertTriangle, Send, ExternalLink, Loader2, Check } from 'lucide-react';
import type { Lead, LeadStatus, LeadPriority, Profile, Industry, LeadProduct } from '../types';
import { STATUS_CONFIG, SOURCE_CONFIG, PRIORITY_CONFIG } from '../types';
import { CustomDatePicker } from './ui/CustomDatePicker';
import { CustomTimePicker } from './ui/CustomTimePicker';
import { format } from 'date-fns';
import { es } from 'date-fns/locale';
import toast from 'react-hot-toast';
import { ManageProductsModal } from './leads/ManageProductsModal';
import { leadDedupeService } from '../services/leadDedupeService';
import {
    evaluateDuplicateGuard,
    getMatchReasonLabel,
    hasEnoughSignalForDuplicateCheck,
    type DuplicatePolicy,
    type GlobalDuplicateMatch,
} from '../utils/leadDedupe';

interface CreateLeadFullscreenProps {
    isOpen: boolean;
    onClose: () => void;
    formData: Partial<Lead>;
    setFormData: (data: Partial<Lead>) => void;
    teamMembers: Profile[];
    industries?: Industry[];
    onSubmit: (e: React.FormEvent, options?: { confirmedDistinct?: boolean }) => void;
    followUpTime: string;
    setFollowUpTime: (time: string) => void;
    products: LeadProduct[];
    loadProducts: () => Promise<void>;
    companyId?: string;
    isAdmin?: boolean;
    isSubmitting?: boolean;
    onOpenExistingLead?: (leadId: string) => void;
}

/* ─── Premium Dropdown (Portal-based to prevent clipping) ─── */
function PremiumSelect({
    value,
    onChange,
    options,
    placeholder,
    icon: Icon
}: {
    value: string;
    onChange: (v: string) => void;
    options: { value: string; label: string; icon?: string; color?: string; bgColor?: string }[];
    placeholder: string;
    icon?: any;
}) {
    const [open, setOpen] = useState(false);
    const [popoverStyle, setPopoverStyle] = useState<React.CSSProperties>({});
    const ref = useRef<HTMLDivElement>(null);
    const portalRef = useRef<HTMLDivElement>(null);
    const btnRef = useRef<HTMLButtonElement>(null);

    const updatePosition = useCallback(() => {
        if (!btnRef.current) return;
        const rect = btnRef.current.getBoundingClientRect();
        const MARGIN = 8;
        const spaceBelow = window.innerHeight - rect.bottom;
        const spaceAbove = rect.top;
        const shouldOpenUp = spaceBelow < 260 && spaceAbove > spaceBelow;

        const width = Math.min(Math.max(rect.width, 220), window.innerWidth - MARGIN * 2);
        const left = Math.max(MARGIN, Math.min(rect.left, window.innerWidth - width - MARGIN));

        if (shouldOpenUp) {
            setPopoverStyle({
                position: 'fixed',
                bottom: `${Math.max(MARGIN, window.innerHeight - rect.top + 6)}px`,
                left: `${left}px`,
                width: `${width}px`,
                zIndex: 10005,
            });
        } else {
            setPopoverStyle({
                position: 'fixed',
                top: `${Math.max(MARGIN, rect.bottom + 6)}px`,
                left: `${left}px`,
                width: `${width}px`,
                zIndex: 10005,
            });
        }
    }, []);

    useEffect(() => {
        if (!open) return;
        updatePosition();
        window.addEventListener('resize', updatePosition);
        window.addEventListener('scroll', updatePosition, true);
        return () => {
            window.removeEventListener('resize', updatePosition);
            window.removeEventListener('scroll', updatePosition, true);
        };
    }, [open, updatePosition]);

    useEffect(() => {
        const handler = (e: MouseEvent) => {
            const inTrigger = ref.current?.contains(e.target as Node);
            const inPortal = portalRef.current?.contains(e.target as Node);
            if (!inTrigger && !inPortal) setOpen(false);
        };
        if (open) {
            document.addEventListener('mousedown', handler);
        }
        return () => document.removeEventListener('mousedown', handler);
    }, [open]);

    const selected = options.find(o => o.value === value);

    return (
        <div className="relative" ref={ref}>
            <button
                ref={btnRef}
                type="button"
                onClick={() => setOpen(!open)}
                className={`w-full h-12 rounded-xl border-2 bg-white px-4 flex items-center justify-between transition-all text-sm cursor-pointer ${open ? 'border-indigo-400 ring-4 ring-indigo-50 shadow-md' : 'border-gray-200 hover:border-gray-300 shadow-sm'
                    }`}
            >
                <div className="flex items-center gap-2.5 min-w-0">
                    {Icon && <Icon className="w-4 h-4 text-gray-400 shrink-0" />}
                    {selected ? (
                        <span className="flex items-center gap-2 font-semibold text-gray-800 truncate">
                            {selected.icon && <span className="text-base">{selected.icon}</span>}
                            {selected.label}
                        </span>
                    ) : (
                        <span className="text-gray-400 font-medium">{placeholder}</span>
                    )}
                </div>
                <ChevronDown className={`w-4 h-4 text-gray-400 shrink-0 transition-transform duration-200 ${open ? 'rotate-180' : ''}`} />
            </button>

            {open &&
                createPortal(
                    <div
                        ref={portalRef}
                        style={popoverStyle}
                        className="bg-white rounded-2xl shadow-2xl border border-gray-200 py-2 animate-in fade-in duration-150 max-h-60 overflow-y-auto overscroll-contain font-sans"
                    >
                        {options.map((opt) => (
                            <button
                                key={opt.value}
                                type="button"
                                onClick={() => { onChange(opt.value); setOpen(false); }}
                                className={`w-full text-left px-4 py-2.5 flex items-center justify-between transition-colors cursor-pointer ${value === opt.value
                                    ? 'bg-indigo-50 text-indigo-700'
                                    : 'text-gray-600 hover:bg-gray-50'
                                    }`}
                            >
                                <span className="flex items-center gap-2.5">
                                    {opt.icon && <span className="text-base">{opt.icon}</span>}
                                    <span className="font-semibold text-sm">{opt.label}</span>
                                </span>
                                {value === opt.value && <CheckCircle className="w-4 h-4 text-indigo-500" />}
                            </button>
                        ))}
                    </div>,
                    document.body
                )}
        </div>
    );
}

export function CreateLeadFullscreen({
    isOpen,
    onClose,
    formData,
    setFormData,
    teamMembers,
    industries,
    onSubmit,
    followUpTime,
    setFollowUpTime,
    products,
    loadProducts,
    companyId,
    isAdmin = false,
    isSubmitting = false,
    onOpenExistingLead,
}: CreateLeadFullscreenProps) {
    const [isManageModalOpen, setIsManageModalOpen] = useState(false);

    // ── Pilar 1: Global Real-Time Anti-Duplicates Radar ──
    const [duplicateMatches, setDuplicateMatches] = useState<GlobalDuplicateMatch[]>([]);
    const [duplicatePolicy, setDuplicatePolicy] = useState<DuplicatePolicy>('block_exact');
    const [isCheckingDuplicates, setIsCheckingDuplicates] = useState(false);
    const [confirmedDistinct, setConfirmedDistinct] = useState(false);
    const [requestingTransferId, setRequestingTransferId] = useState<string | null>(null);
    const [requestedTransferIds, setRequestedTransferIds] = useState<Record<string, boolean>>({});
    const checkSeqRef = useRef(0);

    useEffect(() => {
        window.dispatchEvent(new CustomEvent('arias:mobile-overlay-open', { detail: isOpen }));
        return () => {
            window.dispatchEvent(new CustomEvent('arias:mobile-overlay-open', { detail: false }));
        };
    }, [isOpen]);

    // Reset radar state when modal closes
    useEffect(() => {
        if (!isOpen) {
            setDuplicateMatches([]);
            setConfirmedDistinct(false);
            setIsCheckingDuplicates(false);
            setRequestingTransferId(null);
            setRequestedTransferIds({});
        }
    }, [isOpen]);

    // Debounced live duplicate check across entire company (blind dedupe)
    useEffect(() => {
        if (!isOpen) return;
        const payload = {
            phone: formData.phone || '',
            email: formData.email || '',
            name: formData.name || '',
            company_name: formData.company_name || '',
        };

        if (!hasEnoughSignalForDuplicateCheck(payload)) {
            setDuplicateMatches([]);
            setConfirmedDistinct(false);
            setIsCheckingDuplicates(false);
            return;
        }

        const seq = ++checkSeqRef.current;
        setIsCheckingDuplicates(true);

        const timer = window.setTimeout(async () => {
            try {
                const res = await leadDedupeService.checkDuplicatesGlobal({
                    companyId: companyId || null,
                    phone: payload.phone,
                    email: payload.email,
                    name: payload.name,
                    companyName: payload.company_name,
                });
                if (checkSeqRef.current !== seq) return;
                setDuplicateMatches(res.matches);
                setDuplicatePolicy(res.policy);
                setConfirmedDistinct(false);
            } catch {
                if (checkSeqRef.current !== seq) return;
                setDuplicateMatches([]);
            } finally {
                if (checkSeqRef.current === seq) {
                    setIsCheckingDuplicates(false);
                }
            }
        }, 320);

        return () => window.clearTimeout(timer);
    }, [isOpen, companyId, formData.phone, formData.email, formData.name, formData.company_name]);

    const guardDecision = useMemo(
        () => evaluateDuplicateGuard(duplicateMatches, duplicatePolicy, confirmedDistinct),
        [duplicateMatches, duplicatePolicy, confirmedDistinct]
    );

    const handleRequestTransfer = async (match: GlobalDuplicateMatch) => {
        if (requestingTransferId || requestedTransferIds[match.lead_id]) return;
        setRequestingTransferId(match.lead_id);
        try {
            await leadDedupeService.requestLeadTransfer(
                match.lead_id,
                `Intentó registrar al prospecto "${formData.name || match.name}" desde Nuevo Prospecto.`
            );
            setRequestedTransferIds((prev) => ({ ...prev, [match.lead_id]: true }));
            toast.success(`Solicitud enviada a ${match.assigned_to_name} y administradores`);
        } catch (err: any) {
            toast.error(err?.message || 'No se pudo enviar la solicitud');
        } finally {
            setRequestingTransferId(null);
        }
    };

    const handleFormSubmit = (e: React.FormEvent) => {
        e.preventDefault();
        if (guardDecision.action === 'block_exact') {
            toast.error('Prospecto duplicado: solicita transferencia o abre la ficha existente.');
            return;
        }
        if (guardDecision.action === 'warn_confirm') {
            toast.error('Confirma primero que se trata de una persona distinta.');
            return;
        }
        onSubmit(e, { confirmedDistinct });
    };

    if (!isOpen) return null;

    const today = format(new Date(), 'yyyy-MM-dd');

    const sourceOptions = Object.entries(SOURCE_CONFIG).map(([value, config]) => ({
        value,
        label: config.label,
        icon: config.icon,
    }));

    const statusOptions = Object.entries(STATUS_CONFIG).map(([value, config]) => ({
        value,
        label: config.label,
        icon: config.icon,
    }));

    const memberOptions = teamMembers.map(m => ({
        value: m.id,
        label: m.full_name || m.email || 'Usuario',
        icon: '👤',
    }));

    return createPortal(
        <div className="fixed inset-0 z-[220] h-[100dvh]">
            {/* Overlay: opaque white on mobile, blurred dark on desktop */}
            <div className="absolute inset-0 bg-white md:bg-black/50 md:backdrop-blur-sm" onClick={(e) => { if (e.target === e.currentTarget) onClose(); }} />

            {/* Container: exact dynamic viewport height on mobile | centered modal on desktop */}
            <div className="relative h-[100dvh] md:h-auto md:max-h-[95vh] md:max-w-[920px] md:mx-auto md:mt-[2.5vh] bg-white md:rounded-2xl md:shadow-2xl flex flex-col overflow-hidden">

                {/* ═══ Header ═══ */}
                <div className="h-14 bg-gradient-to-r from-indigo-600 to-blue-600 flex items-center justify-between px-5 shrink-0">
                    <div className="flex items-center gap-2.5">
                        <div className="w-7 h-7 rounded-lg bg-white/20 flex items-center justify-center">
                            <Plus className="w-4 h-4 text-white" />
                        </div>
                        <h1 className="text-sm font-bold text-white tracking-tight uppercase">Nuevo Prospecto</h1>
                    </div>
                    <button
                        onClick={onClose}
                        type="button"
                        className="w-7 h-7 rounded-full bg-white/20 hover:bg-white/30 flex items-center justify-center transition-colors"
                    >
                        <X className="w-4 h-4 text-white" />
                    </button>
                </div>

                <form onSubmit={handleFormSubmit} className="flex-1 min-h-0 flex flex-col overflow-hidden">
                    <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain pb-28 md:pb-6">

                        {/* ═══════════════════════════════════════════ */}
                        {/* STEP 1: ¿QUIÉN ES? — Lo más importante     */}
                        {/* ═══════════════════════════════════════════ */}
                        <div className="px-5 md:px-8 pt-6 pb-5">
                            <div className="flex items-center gap-2.5 mb-5">
                                <div className="w-6 h-6 rounded-full bg-indigo-600 text-white text-xs font-black flex items-center justify-center">1</div>
                                <h2 className="text-sm font-black text-gray-900 uppercase tracking-widest">¿Quién es el contacto?</h2>
                            </div>

                            <div className="grid grid-cols-1 md:grid-cols-2 gap-x-6 gap-y-4">
                                {/* Nombre — PROTAGONISTA */}
                                <div className="md:col-span-2">
                                    <label className="block text-[10px] font-black text-gray-500 uppercase tracking-[0.15em] mb-1.5">
                                        Nombre Completo *
                                    </label>
                                    <input
                                        required
                                        value={formData.name || ''}
                                        onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                                        className="w-full h-13 rounded-xl border-2 border-gray-200 focus:border-indigo-500 focus:ring-4 focus:ring-indigo-50 font-semibold text-gray-900 bg-white px-4 shadow-sm outline-none transition-all text-base placeholder:text-gray-300"
                                        placeholder="Ej: María García López"
                                        autoFocus
                                    />
                                </div>

                                {/* Empresa */}
                                <div>
                                    <label className="block text-[10px] font-black text-gray-500 uppercase tracking-[0.15em] mb-1.5">Empresa</label>
                                    <div className="relative">
                                        <Building2 className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
                                        <input
                                            value={formData.company_name || ''}
                                            onChange={(e) => setFormData({ ...formData, company_name: e.target.value })}
                                            className="w-full h-12 rounded-xl border-2 border-gray-200 focus:border-indigo-500 focus:ring-4 focus:ring-indigo-50 font-medium text-gray-700 bg-white pl-11 pr-4 shadow-sm outline-none transition-all text-sm placeholder:text-gray-300"
                                            placeholder="Nombre de la empresa"
                                        />
                                    </div>
                                </div>

                                {/* Teléfono */}
                                <div>
                                    <label className="block text-[10px] font-black text-gray-500 uppercase tracking-[0.15em] mb-1.5">Teléfono</label>
                                    <div className="relative">
                                        <Phone className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
                                        <input
                                            value={formData.phone || ''}
                                            onChange={(e) => setFormData({ ...formData, phone: e.target.value })}
                                            className="w-full h-12 rounded-xl border-2 border-gray-200 focus:border-indigo-500 focus:ring-4 focus:ring-indigo-50 font-medium text-gray-700 bg-white pl-11 pr-4 shadow-sm outline-none transition-all text-sm placeholder:text-gray-300"
                                            placeholder="+503 7000-0000"
                                        />
                                    </div>
                                </div>

                                {/* Email */}
                                <div>
                                    <label className="block text-[10px] font-black text-gray-500 uppercase tracking-[0.15em] mb-1.5">Email</label>
                                    <div className="relative">
                                        <Mail className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
                                        <input
                                            type="email"
                                            value={formData.email || ''}
                                            onChange={(e) => setFormData({ ...formData, email: e.target.value })}
                                            className="w-full h-12 rounded-xl border-2 border-gray-200 focus:border-indigo-500 focus:ring-4 focus:ring-indigo-50 font-medium text-gray-700 bg-white pl-11 pr-4 shadow-sm outline-none transition-all text-sm placeholder:text-gray-300"
                                            placeholder="correo@ejemplo.com"
                                        />
                                    </div>
                                </div>

                                {/* Dirección */}
                                <div>
                                    <label className="block text-[10px] font-black text-gray-500 uppercase tracking-[0.15em] mb-1.5">Dirección</label>
                                    <div className="relative">
                                        <MapPin className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
                                        <input
                                            value={formData.address || ''}
                                            onChange={(e) => setFormData({ ...formData, address: e.target.value })}
                                            className="w-full h-12 rounded-xl border-2 border-gray-200 focus:border-indigo-500 focus:ring-4 focus:ring-indigo-50 font-medium text-gray-700 bg-white pl-11 pr-4 shadow-sm outline-none transition-all text-sm placeholder:text-gray-300"
                                            placeholder="San Salvador, El Salvador"
                                        />
                                    </div>
                                </div>
                            </div>

                            {/* ── PILAR 1: Radar Anti-Duplicados Global (Blind Dedupe) ── */}
                            {isCheckingDuplicates && duplicateMatches.length === 0 && (
                                <div className="mt-4 flex items-center gap-2 text-xs font-semibold text-indigo-600 bg-indigo-50/70 border border-indigo-100 rounded-xl px-3.5 py-2">
                                    <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
                                    <span>Verificando coincidencias en toda la empresa...</span>
                                </div>
                            )}

                            {duplicateMatches.length > 0 && (
                                <div
                                    data-testid="duplicate-radar-banner"
                                    className={`mt-4 rounded-2xl border-2 p-4 shadow-sm animate-in fade-in duration-200 ${
                                        guardDecision.action === 'block_exact'
                                            ? 'bg-rose-50/95 border-rose-300'
                                            : 'bg-amber-50/95 border-amber-300'
                                    }`}
                                >
                                    <div className="flex items-start gap-3">
                                        <div
                                            className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
                                                guardDecision.action === 'block_exact'
                                                    ? 'bg-rose-600 text-white'
                                                    : 'bg-amber-500 text-white'
                                            }`}
                                        >
                                            {guardDecision.action === 'block_exact' ? (
                                                <ShieldAlert className="w-5 h-5" />
                                            ) : (
                                                <AlertTriangle className="w-5 h-5" />
                                            )}
                                        </div>
                                        <div className="flex-1 min-w-0">
                                            <div className="flex flex-wrap items-center justify-between gap-2">
                                                <h3
                                                    className={`text-xs font-black uppercase tracking-wider ${
                                                        guardDecision.action === 'block_exact'
                                                            ? 'text-rose-900'
                                                            : 'text-amber-900'
                                                    }`}
                                                >
                                                    {guardDecision.action === 'block_exact'
                                                        ? 'Duplicado Exacto Detectado — Creación Bloqueada'
                                                        : 'Posible Prospecto Duplicado en la Empresa'}
                                                </h3>
                                                <span
                                                    className={`text-[10px] font-black px-2 py-0.5 rounded-full uppercase ${
                                                        guardDecision.action === 'block_exact'
                                                            ? 'bg-rose-200/80 text-rose-800'
                                                            : 'bg-amber-200/80 text-amber-900'
                                                    }`}
                                                >
                                                    {duplicateMatches.length}{' '}
                                                    {duplicateMatches.length === 1 ? 'coincidencia' : 'coincidencias'}
                                                </span>
                                            </div>
                                            <p
                                                className={`text-xs font-medium mt-1 ${
                                                    guardDecision.action === 'block_exact'
                                                        ? 'text-rose-800'
                                                        : 'text-amber-800'
                                                }`}
                                            >
                                                {guardDecision.message ||
                                                    'Verifica las fichas existentes antes de continuar.'}
                                            </p>

                                            <div className="mt-3 space-y-2">
                                                {duplicateMatches.map((match) => {
                                                    const isSent = !!requestedTransferIds[match.lead_id];
                                                    const isSending = requestingTransferId === match.lead_id;
                                                    const canOpen = match.is_mine || isAdmin;
                                                    const lastTouch = match.last_follow_up_at || match.created_at;
                                                    const formattedDate = (() => {
                                                        try {
                                                            return lastTouch
                                                                ? format(new Date(lastTouch), 'dd MMM yyyy', { locale: es })
                                                                : 'Sin contacto';
                                                        } catch {
                                                            return '—';
                                                        }
                                                    })();

                                                    return (
                                                        <div
                                                            key={match.lead_id}
                                                            className="bg-white rounded-xl border border-slate-200/90 px-3.5 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 shadow-2xs"
                                                        >
                                                            <div className="min-w-0">
                                                                <div className="flex flex-wrap items-center gap-1.5">
                                                                    <span className="text-sm font-black text-slate-900 truncate">
                                                                        {match.name}
                                                                    </span>
                                                                    {match.company_name && (
                                                                        <span className="text-xs font-semibold text-slate-500 truncate">
                                                                            · {match.company_name}
                                                                        </span>
                                                                    )}
                                                                    <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-indigo-50 text-indigo-700 border border-indigo-100">
                                                                        {match.status}
                                                                    </span>
                                                                </div>
                                                                <div className="flex flex-wrap items-center gap-1.5 mt-1 text-[11px] font-semibold text-slate-600">
                                                                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-slate-100 text-slate-700">
                                                                        <UserCheck className="w-3 h-3 text-indigo-500" />
                                                                        {match.is_mine
                                                                            ? 'En tu cartera'
                                                                            : `Cartera de ${match.assigned_to_name}`}
                                                                    </span>
                                                                    <span className="text-slate-400">·</span>
                                                                    <span className="text-slate-500">
                                                                        Última actividad: {formattedDate}
                                                                    </span>
                                                                    {(match.match_reasons || []).map((reason) => (
                                                                        <span
                                                                            key={reason}
                                                                            className={`text-[10px] font-black px-1.5 py-0.5 rounded-md ${
                                                                                reason === 'exact_phone' || reason === 'exact_email'
                                                                                    ? 'bg-rose-100 text-rose-700'
                                                                                    : 'bg-amber-100 text-amber-800'
                                                                            }`}
                                                                        >
                                                                            {getMatchReasonLabel(reason)}
                                                                        </span>
                                                                    ))}
                                                                </div>
                                                            </div>

                                                            <div className="flex items-center gap-1.5 shrink-0">
                                                                {canOpen && onOpenExistingLead && (
                                                                    <button
                                                                        type="button"
                                                                        onClick={() => {
                                                                            onClose();
                                                                            onOpenExistingLead(match.lead_id);
                                                                        }}
                                                                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold transition shadow-xs cursor-pointer"
                                                                    >
                                                                        <ExternalLink className="w-3.5 h-3.5" />
                                                                        Abrir ficha
                                                                    </button>
                                                                )}
                                                                {!match.is_mine && (
                                                                    <button
                                                                        type="button"
                                                                        disabled={isSent || isSending}
                                                                        onClick={() => handleRequestTransfer(match)}
                                                                        className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition shadow-xs cursor-pointer ${
                                                                            isSent
                                                                                ? 'bg-emerald-50 text-emerald-700 border border-emerald-200 cursor-default'
                                                                                : 'bg-slate-900 hover:bg-slate-800 text-white'
                                                                        }`}
                                                                    >
                                                                        {isSending ? (
                                                                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                                                        ) : isSent ? (
                                                                            <Check className="w-3.5 h-3.5" />
                                                                        ) : (
                                                                            <Send className="w-3.5 h-3.5" />
                                                                        )}
                                                                        {isSent ? 'Solicitud enviada' : 'Solicitar transferencia'}
                                                                    </button>
                                                                )}
                                                            </div>
                                                        </div>
                                                    );
                                                })}
                                            </div>

                                            {guardDecision.action !== 'block_exact' && (
                                                <label className="mt-3 flex items-center gap-2.5 cursor-pointer select-none bg-white/80 border border-amber-200 rounded-xl px-3 py-2">
                                                    <input
                                                        type="checkbox"
                                                        checked={confirmedDistinct}
                                                        onChange={(e) => setConfirmedDistinct(e.target.checked)}
                                                        className="w-4 h-4 rounded border-amber-400 text-indigo-600 focus:ring-indigo-500"
                                                    />
                                                    <span className="text-xs font-bold text-amber-950">
                                                        Confirmo que es una persona/empresa distinta y deseo crear esta ficha igualmente.
                                                    </span>
                                                </label>
                                            )}
                                        </div>
                                    </div>
                                </div>
                            )}
                        </div>

                        {/* Divider */}
                        <div className="mx-5 md:mx-8 border-t border-dashed border-gray-200" />

                        {/* ═══════════════════════════════════════════ */}
                        {/* STEP 2: NEGOCIO — Configuración del deal   */}
                        {/* ═══════════════════════════════════════════ */}
                        <div className="px-5 md:px-8 pt-5 pb-5">
                            <div className="flex items-center gap-2.5 mb-5">
                                <div className="w-6 h-6 rounded-full bg-emerald-600 text-white text-xs font-black flex items-center justify-center">2</div>
                                <h2 className="text-sm font-black text-gray-900 uppercase tracking-widest">Detalles del Negocio</h2>
                            </div>

                            <div className="grid grid-cols-1 md:grid-cols-3 gap-x-5 gap-y-4">
                                {/* Fecha de Ingreso */}
                                <div>
                                    <label className="block text-[10px] font-black text-gray-500 uppercase tracking-[0.15em] mb-1.5">
                                        Fecha de Ingreso
                                    </label>
                                    <CustomDatePicker
                                        value={formData.created_at ? format(new Date(formData.created_at), 'yyyy-MM-dd') : today}
                                        onChange={(date) => {
                                            if (date) {
                                                setFormData({ ...formData, created_at: new Date(`${date}T12:00:00`).toISOString() });
                                            }
                                        }}
                                        variant="light"
                                        className="w-full"
                                    />
                                </div>

                                {/* Valor Pipeline */}
                                <div>
                                    <label className="block text-[10px] font-black text-gray-500 uppercase tracking-[0.15em] mb-1.5">Valor Pipeline ($)</label>
                                    <div className="relative">
                                        <DollarSign className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
                                        <input
                                            type="number"
                                            value={formData.value || ''}
                                            onChange={(e) => setFormData({ ...formData, value: Number(e.target.value) })}
                                            className="w-full h-12 rounded-xl border-2 border-gray-200 focus:border-indigo-500 focus:ring-4 focus:ring-indigo-50 font-medium text-gray-700 bg-white pl-11 pr-4 shadow-sm outline-none transition-all text-sm placeholder:text-gray-300"
                                            placeholder="0.00"
                                        />
                                    </div>
                                </div>

                                {/* Monto de Cierre */}
                                <div>
                                    <label className="block text-[10px] font-black text-gray-500 uppercase tracking-[0.15em] mb-1.5">Monto Cierre ($)</label>
                                    <div className="relative">
                                        <DollarSign className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-emerald-400" />
                                        <input
                                            type="number"
                                            value={formData.closing_amount || ''}
                                            onChange={(e) => setFormData({ ...formData, closing_amount: Number(e.target.value) })}
                                            className="w-full h-12 rounded-xl border-2 border-gray-200 focus:border-emerald-500 focus:ring-4 focus:ring-emerald-50 font-medium text-gray-700 bg-white pl-11 pr-4 shadow-sm outline-none transition-all text-sm placeholder:text-gray-300"
                                            placeholder="0.00"
                                        />
                                    </div>
                                </div>

                                {/* Prioridad — Pill buttons premium */}
                                <div>
                                    <label className="block text-[10px] font-black text-gray-500 uppercase tracking-[0.15em] mb-1.5">Temperatura</label>
                                    <div className="grid grid-cols-4 gap-1.5">
                                        {(Object.entries(PRIORITY_CONFIG) as [LeadPriority, { label: string; icon: string; color: string }][]).map(([key, config]) => (
                                            <button
                                                key={key}
                                                type="button"
                                                onClick={() => setFormData({ ...formData, priority: key })}
                                                className={`h-12 rounded-xl border-2 flex flex-col items-center justify-center gap-0.5 transition-all text-xs font-bold ${formData.priority === key
                                                    ? 'border-indigo-500 bg-indigo-50 text-indigo-700 shadow-md scale-[1.02]'
                                                    : 'border-gray-200 text-gray-400 hover:border-gray-300 hover:bg-gray-50'
                                                    }`}
                                            >
                                                <span className="text-sm leading-none">{config.icon}</span>
                                                <span className="text-[9px] font-black uppercase">{config.label}</span>
                                            </button>
                                        ))}
                                    </div>
                                </div>

                                {/* Fuente — Premium Dropdown */}
                                <div>
                                    <label className="block text-[10px] font-black text-gray-500 uppercase tracking-[0.15em] mb-1.5">Fuente / Origen</label>
                                    <PremiumSelect
                                        value={formData.source || ''}
                                        onChange={(v) => setFormData({ ...formData, source: v })}
                                        options={sourceOptions}
                                        placeholder="Seleccionar fuente..."
                                        icon={Globe}
                                    />
                                </div>

                                {/* Rubro / Industria — Premium Dropdown */}
                                <div>
                                    <label className="block text-[10px] font-black text-gray-500 uppercase tracking-[0.15em] mb-1.5">Rubro / Industria</label>
                                    <PremiumSelect
                                        value={formData.industry || ''}
                                        onChange={(v) => setFormData({ ...formData, industry: v })}
                                        options={(industries || []).map(ind => ({ value: ind.name, label: ind.name }))}
                                        placeholder="Seleccionar rubro..."
                                        icon={Building2}
                                    />
                                </div>

                                {/* Estado — Premium Dropdown */}
                                <div>
                                    <label className="block text-[10px] font-black text-gray-500 uppercase tracking-[0.15em] mb-1.5">Estado</label>
                                    <PremiumSelect
                                        value={formData.status || 'Prospecto'}
                                        onChange={(v) => setFormData({ ...formData, status: v as LeadStatus })}
                                        options={statusOptions}
                                        placeholder="Seleccionar estado..."
                                    />
                                </div>

                                {/* Producto de Interés — Premium Dropdown */}
                                <div>
                                    <label className="block text-[10px] font-black text-gray-500 uppercase tracking-[0.15em] mb-1.5 flex items-center justify-between">
                                        <span>Producto</span>
                                        <button
                                            type="button"
                                            onClick={() => setIsManageModalOpen(true)}
                                            className="text-indigo-600 hover:text-indigo-800 font-bold text-[9px] lowercase tracking-wide cursor-pointer font-black"
                                        >
                                            + gestionar
                                        </button>
                                    </label>
                                    <PremiumSelect
                                        value={formData.interested_product_id || ''}
                                        onChange={(v) => setFormData({ ...formData, interested_product_id: v || null })}
                                        options={[
                                            { value: '', label: 'Sin especificar', icon: '📦' },
                                            ...products.map(p => ({ value: p.id, label: p.name, icon: '📦' }))
                                        ]}
                                        placeholder="Seleccionar producto..."
                                        icon={Box}
                                    />
                                </div>

                                {/* Responsable — Premium Dropdown */}
                                <div>
                                    <label className="block text-[10px] font-black text-gray-500 uppercase tracking-[0.15em] mb-1.5">Responsable Principal *</label>
                                    <PremiumSelect
                                        value={formData.assigned_to || ''}
                                        onChange={(v) => setFormData({ ...formData, assigned_to: v })}
                                        options={memberOptions}
                                        placeholder="Seleccionar responsable..."
                                        icon={UserCheck}
                                    />
                                </div>
                            </div>
                        </div>

                        {/* Divider */}
                        <div className="mx-5 md:mx-8 border-t border-dashed border-gray-200" />

                        {/* ═══════════════════════════════════════════ */}
                        {/* STEP 3: SEGUIMIENTO — Opcional              */}
                        {/* ═══════════════════════════════════════════ */}
                        <div className="px-5 md:px-8 pt-5 pb-6">
                            <div className="flex items-center gap-2.5 mb-5">
                                <div className="w-6 h-6 rounded-full bg-amber-500 text-white text-xs font-black flex items-center justify-center">3</div>
                                <h2 className="text-sm font-black text-gray-900 uppercase tracking-widest">Próximo Seguimiento</h2>
                                <span className="text-[10px] font-semibold text-gray-400 bg-gray-100 px-2 py-0.5 rounded-full">Opcional</span>
                            </div>

                            <div className="grid grid-cols-1 md:grid-cols-3 gap-x-5 gap-y-4">
                                {/* Fecha */}
                                <div>
                                    <label className="block text-[10px] font-black text-gray-500 uppercase tracking-[0.15em] mb-1.5">Fecha</label>
                                    <CustomDatePicker
                                        value={formData.next_followup_date || ''}
                                        onChange={(date) => setFormData({ ...formData, next_followup_date: date || '' })}
                                        variant="light"
                                        className="w-full"
                                    />
                                </div>

                                {/* Hora */}
                                <div>
                                    <label className="block text-[10px] font-black text-gray-500 uppercase tracking-[0.15em] mb-1.5">
                                        <span className="flex items-center gap-1"><Clock className="w-3 h-3" />Hora</span>
                                    </label>
                                    <div className={!formData.next_followup_date ? 'opacity-40 pointer-events-none' : ''}>
                                        <CustomTimePicker
                                            value={followUpTime}
                                            onChange={setFollowUpTime}
                                            className="!h-12 !rounded-xl !border-2 !border-gray-200 !text-sm"
                                        />
                                    </div>
                                </div>

                                {/* Asignado */}
                                <div>
                                    <label className="block text-[10px] font-black text-gray-500 uppercase tracking-[0.15em] mb-1.5">Asignado a</label>
                                    <PremiumSelect
                                        value={formData.next_followup_assignee || ''}
                                        onChange={(v) => setFormData({ ...formData, next_followup_assignee: v })}
                                        options={[{ value: '', label: 'Mismo responsable', icon: '👤' }, ...memberOptions]}
                                        placeholder="Mismo responsable"
                                        icon={UserCheck}
                                    />
                                </div>

                                {/* Notas */}
                                <div>
                                    <label className="block text-[10px] font-black text-gray-500 uppercase tracking-[0.15em] mb-1.5">Notas de acción</label>
                                    <div className="relative">
                                        <StickyNote className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
                                        <input
                                            value={formData.next_action_notes || ''}
                                            onChange={(e) => setFormData({ ...formData, next_action_notes: e.target.value })}
                                            className="w-full h-12 rounded-xl border-2 border-gray-200 focus:border-indigo-500 focus:ring-4 focus:ring-indigo-50 font-medium text-gray-700 bg-white pl-11 pr-4 shadow-sm outline-none transition-all text-sm placeholder:text-gray-300"
                                            placeholder="Llamar para cotizar..."
                                        />
                                    </div>
                                </div>
                            </div>
                        </div>
                    </div>

                    {/* ═══ Footer ═══ */}
                    <div className="px-5 md:px-8 pt-3.5 pb-[max(1rem,env(safe-area-inset-bottom))] bg-white/95 backdrop-blur-md border-t border-gray-200/80 shadow-[0_-6px_20px_rgba(15,23,42,0.06)] shrink-0">
                        <div className="flex items-center gap-3">
                            <button
                                type="button"
                                onClick={onClose}
                                className="px-6 h-12 rounded-xl border-2 border-gray-200 text-gray-500 font-bold text-sm hover:bg-gray-100 transition-all hidden md:block"
                            >
                                Cancelar
                            </button>
                            <button
                                type="submit"
                                disabled={
                                    isSubmitting ||
                                    guardDecision.action === 'block_exact' ||
                                    guardDecision.action === 'warn_confirm'
                                }
                                className={`flex-1 h-12 rounded-xl font-black text-sm uppercase tracking-widest transition-all flex items-center justify-center gap-2 ${
                                    guardDecision.action === 'block_exact'
                                        ? 'bg-rose-200 text-rose-800 cursor-not-allowed'
                                        : guardDecision.action === 'warn_confirm'
                                        ? 'bg-amber-200 text-amber-900 cursor-not-allowed'
                                        : 'bg-indigo-600 hover:bg-indigo-700 text-white shadow-lg shadow-indigo-500/20 active:scale-[0.98]'
                                }`}
                            >
                                {isSubmitting ? (
                                    <>
                                        <Loader2 className="w-4 h-4 animate-spin" />
                                        GUARDANDO...
                                    </>
                                ) : guardDecision.action === 'block_exact' ? (
                                    <>
                                        <ShieldAlert className="w-4 h-4" />
                                        PROSPECTO DUPLICADO · BLOQUEADO
                                    </>
                                ) : guardDecision.action === 'warn_confirm' ? (
                                    <>
                                        <AlertTriangle className="w-4 h-4" />
                                        CONFIRMA ARRIBA PARA CREAR
                                    </>
                                ) : (
                                    <>
                                        <Plus className="w-4 h-4" />
                                        CREAR PROSPECTO
                                    </>
                                )}
                            </button>
                        </div>
                    </div>
                </form>
            </div>
            <ManageProductsModal
                isOpen={isManageModalOpen}
                onClose={() => setIsManageModalOpen(false)}
                onProductsChanged={loadProducts}
            />
        </div>,
        document.body
    );
}
