import { useEffect, useMemo, useState } from 'react';
import {
    Building2,
    Calendar,
    Check,
    ExternalLink,
    Loader2,
    Megaphone,
    Send,
    ShieldCheck,
    Trash2,
    UserCheck,
    Users,
    X,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import toast from 'react-hot-toast';
import { useAuth } from '../../auth/AuthProvider';
import type { SocialAccount } from '../../services/social/socialPublishService';
import type { MetaAdsCampaignPoint } from '../../services/social/metaAdsService';
import {
    socialAgencyService,
    type CompanyCollaboratorOption,
    type SocialAgencyAccessRow,
} from '../../services/social/socialAgencyService';
import { groupSocialBrands } from '../../lib/socialBrandMatcher';

interface SocialAgencyAccessModalProps {
    open: boolean;
    companyId: string;
    accounts: SocialAccount[];
    campaigns?: MetaAdsCampaignPoint[];
    onClose: () => void;
}

export function SocialAgencyAccessModal({
    open,
    companyId,
    accounts,
    campaigns = [],
    onClose,
}: SocialAgencyAccessModalProps) {
    const { profile } = useAuth();
    const [loading, setLoading] = useState(false);
    const [saving, setSaving] = useState(false);
    const [collaborators, setCollaborators] = useState<CompanyCollaboratorOption[]>([]);
    const [rows, setRows] = useState<SocialAgencyAccessRow[]>([]);
    const [selectedUserId, setSelectedUserId] = useState<string>('');

    // Form fields for currently selected collaborator
    const [enabled, setEnabled] = useState(false);
    const [canPlanning, setCanPlanning] = useState(true);
    const [canPublish, setCanPublish] = useState(true);
    const [canMetaAds, setCanMetaAds] = useState(true);
    const [publishRequiresApproval, setPublishRequiresApproval] = useState(false);
    const [allowedAccountIds, setAllowedAccountIds] = useState<string[]>([]);
    const [campaignScope, setCampaignScope] = useState<'own_and_assigned' | 'all_account'>('own_and_assigned');
    const [assignedCampaignIds, setAssignedCampaignIds] = useState<string[]>([]);
    const [maxDailyBudgetUsd, setMaxDailyBudgetUsd] = useState<string>('50');
    const [notes, setNotes] = useState<string>('');

    const publishableAccounts = useMemo(
        () => accounts.filter((a) => a.platform !== 'meta_ads'),
        [accounts],
    );
    const brandGroups = useMemo(() => groupSocialBrands(accounts), [accounts]);

    const rowByUserId = useMemo(() => {
        const map = new Map<string, SocialAgencyAccessRow>();
        for (const r of rows) map.set(r.user_id, r);
        return map;
    }, [rows]);

    const hydrateFormForUser = (userId: string, existingMap: Map<string, SocialAgencyAccessRow>) => {
        const existing = existingMap.get(userId);
        if (existing) {
            setEnabled(Boolean(existing.enabled));
            setCanPlanning(Boolean(existing.can_planning));
            setCanPublish(Boolean(existing.can_publish));
            setCanMetaAds(Boolean(existing.can_meta_ads));
            setPublishRequiresApproval(Boolean(existing.publish_requires_approval));
            setAllowedAccountIds(existing.allowed_account_ids || []);
            setCampaignScope(existing.campaign_scope === 'all_account' ? 'all_account' : 'own_and_assigned');
            setAssignedCampaignIds(existing.assigned_campaign_ids || []);
            setMaxDailyBudgetUsd(
                existing.max_daily_budget_usd !== null && existing.max_daily_budget_usd !== undefined
                    ? String(existing.max_daily_budget_usd)
                    : '',
            );
            setNotes(existing.notes || '');
        } else {
            setEnabled(false);
            setCanPlanning(true);
            setCanPublish(true);
            setCanMetaAds(true);
            setPublishRequiresApproval(false);
            setAllowedAccountIds([]);
            setCampaignScope('own_and_assigned');
            setAssignedCampaignIds([]);
            setMaxDailyBudgetUsd('50');
            setNotes('');
        }
    };

    useEffect(() => {
        if (!open || !companyId) return;
        let cancelled = false;
        setLoading(true);
        Promise.all([
            socialAgencyService.listCompanyCollaborators(companyId),
            socialAgencyService.listCompanyAgencyAccess(companyId),
        ])
            .then(([collabs, accessRows]) => {
                if (cancelled) return;
                setCollaborators(collabs);
                setRows(accessRows);
                const map = new Map(accessRows.map((r) => [r.user_id, r]));
                const initialId =
                    (selectedUserId && collabs.some((c) => c.id === selectedUserId) ? selectedUserId : '') ||
                    accessRows.find((r) => r.enabled)?.user_id ||
                    collabs[0]?.id ||
                    '';
                setSelectedUserId(initialId);
                if (initialId) hydrateFormForUser(initialId, map);
            })
            .catch((err: any) => {
                if (!cancelled) toast.error(err?.message || 'Error al cargar accesos de agencias');
            })
            .finally(() => {
                if (!cancelled) setLoading(false);
            });
        return () => {
            cancelled = true;
        };
    }, [open, companyId]);

    if (!open) return null;

    const handleSelectUser = (userId: string) => {
        setSelectedUserId(userId);
        hydrateFormForUser(userId, rowByUserId);
    };

    const toggleBrandAccounts = (accountIdsInBrand: string[]) => {
        const allSelected = accountIdsInBrand.every((id) => allowedAccountIds.includes(id));
        if (allSelected) {
            setAllowedAccountIds((prev) => prev.filter((id) => !accountIdsInBrand.includes(id)));
        } else {
            setAllowedAccountIds((prev) => [...new Set([...prev, ...accountIdsInBrand])]);
        }
    };

    const toggleCampaignAssign = (campId: string) => {
        setAssignedCampaignIds((prev) =>
            prev.includes(campId) ? prev.filter((id) => id !== campId) : [...prev, campId],
        );
    };

    const handleSave = async () => {
        if (!selectedUserId) {
            toast.error('Selecciona un usuario primero');
            return;
        }
        if (enabled && !canPlanning && !canPublish && !canMetaAds) {
            toast.error('Activa al menos 1 módulo (Planning, Panel de Publicación o Campañas Meta)');
            return;
        }
        if (enabled && allowedAccountIds.length === 0) {
            toast.error('Selecciona al menos 1 marca / página asignada para esta agencia');
            return;
        }

        const capTrim = maxDailyBudgetUsd.trim();
        let parsedCap: number | null = null;
        if (capTrim) {
            const n = Number(capTrim);
            if (!Number.isFinite(n) || n < 2 || n > 500) {
                toast.error('El tope diario debe estar entre $2 y $500 USD (o déjalo vacío sin tope)');
                return;
            }
            parsedCap = n;
        }

        const derivedPageIds = [
            ...new Set(
                publishableAccounts
                    .filter((a) => allowedAccountIds.includes(a.id))
                    .map((a) => String((a.metadata as any)?.page_id || a.account_id || '').trim())
                    .filter(Boolean),
            ),
        ];

        setSaving(true);
        try {
            const saved = await socialAgencyService.upsertAgencyAccess({
                company_id: companyId,
                user_id: selectedUserId,
                enabled,
                can_planning: canPlanning,
                can_publish: canPublish,
                can_meta_ads: canMetaAds,
                publish_requires_approval: publishRequiresApproval,
                allowed_account_ids: allowedAccountIds,
                allowed_page_ids: derivedPageIds,
                campaign_scope: campaignScope,
                assigned_campaign_ids: assignedCampaignIds,
                max_daily_budget_usd: parsedCap,
                notes,
                updated_by: profile?.id || null,
            });
            setRows((prev) => [saved, ...prev.filter((r) => r.user_id !== saved.user_id)]);
            toast.success(
                enabled
                    ? 'Acceso de Agencia guardado y activado con aislamiento estricto'
                    : 'Modo Agencia desactivado para este usuario',
            );
        } catch (err: any) {
            toast.error(err?.message || 'No se pudo guardar el acceso de agencia');
        } finally {
            setSaving(false);
        }
    };

    const handleRevoke = async () => {
        if (!selectedUserId || !rowByUserId.has(selectedUserId)) return;
        setSaving(true);
        try {
            await socialAgencyService.removeAgencyAccess(companyId, selectedUserId);
            setRows((prev) => prev.filter((r) => r.user_id !== selectedUserId));
            setEnabled(false);
            setAllowedAccountIds([]);
            setAssignedCampaignIds([]);
            toast.success('Acceso de Agencia revocado');
        } catch (err: any) {
            toast.error(err?.message || 'No se pudo revocar el acceso');
        } finally {
            setSaving(false);
        }
    };

    const selectedCollab = collaborators.find((c) => c.id === selectedUserId) || null;
    const activeAgencyCount = rows.filter((r) => r.enabled).length;

    return (
        <div
            data-testid="social-agency-access-modal"
            className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-[1px] flex items-center justify-center p-4"
        >
            <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-4xl max-h-[90vh] flex flex-col overflow-hidden">
                {/* Header */}
                <div className="px-6 py-4 bg-[#0F172A] text-white flex items-center justify-between gap-4">
                    <div className="min-w-0">
                        <div className="flex items-center gap-2">
                            <ShieldCheck className="w-4 h-4 text-sky-400" />
                            <h3 className="text-sm font-bold">Acceso Agencias — Social Media Hub y Meta Ads</h3>
                            {activeAgencyCount > 0 && (
                                <span className="px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 text-[10px] font-bold">
                                    {activeAgencyCount} activa{activeAgencyCount === 1 ? '' : 's'}
                                </span>
                            )}
                        </div>
                        <p className="text-[11px] text-slate-300 mt-0.5">
                            Asigna a cada agencia únicamente sus marcas, módulos (sin Flyer Studio) y campañas. Nunca ven tus clientes, teléfonos ni ventas.
                        </p>
                    </div>
                    <button
                        type="button"
                        onClick={onClose}
                        className="p-1.5 rounded-lg text-slate-300 hover:bg-white/10 hover:text-white cursor-pointer"
                    >
                        <X className="w-4 h-4" />
                    </button>
                </div>

                {/* Body */}
                <div className="flex-1 overflow-hidden grid grid-cols-1 md:grid-cols-12">
                    {/* Left: Collaborators list */}
                    <div className="md:col-span-4 border-b md:border-b-0 md:border-r border-slate-200 bg-slate-50/70 flex flex-col overflow-hidden">
                        <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between gap-2">
                            <span className="text-[11px] font-bold uppercase tracking-wide text-slate-500 flex items-center gap-1.5">
                                <Users className="w-3.5 h-3.5" /> Usuarios ({collaborators.length})
                            </span>
                            <Link
                                to="/company/team"
                                onClick={onClose}
                                className="inline-flex items-center gap-1 text-[10.5px] font-bold text-[#1D4ED8] hover:underline"
                            >
                                + Invitar usuario <ExternalLink className="w-3 h-3" />
                            </Link>
                        </div>

                        <div className="flex-1 overflow-y-auto divide-y divide-slate-200/70">
                            {loading ? (
                                <div className="p-6 text-center text-xs text-slate-400 flex items-center justify-center gap-2">
                                    <Loader2 className="w-4 h-4 animate-spin" /> Cargando usuarios…
                                </div>
                            ) : collaborators.length === 0 ? (
                                <div className="p-5 text-xs text-slate-500 space-y-2">
                                    <p className="font-semibold text-slate-700">Aún no hay usuarios colaboradores en esta empresa.</p>
                                    <p className="text-[11px]">
                                        Crea primero el usuario de la agencia en <strong>Equipo</strong> (con rol Colaborador) y luego actívale Modo Agencia aquí.
                                    </p>
                                </div>
                            ) : (
                                collaborators.map((c) => {
                                    const row = rowByUserId.get(c.id);
                                    const isActive = Boolean(row?.enabled);
                                    const selected = selectedUserId === c.id;
                                    return (
                                        <button
                                            key={c.id}
                                            type="button"
                                            onClick={() => handleSelectUser(c.id)}
                                            className={`w-full px-4 py-3 text-left transition cursor-pointer flex items-center justify-between gap-2 ${
                                                selected ? 'bg-white border-l-4 border-l-[#1D4ED8]' : 'hover:bg-white/70'
                                            }`}
                                        >
                                            <div className="min-w-0">
                                                <div className="text-xs font-bold text-slate-900 truncate">
                                                    {c.full_name || c.email.split('@')[0]}
                                                </div>
                                                <div className="text-[10.5px] text-slate-500 truncate">{c.email}</div>
                                            </div>
                                            {isActive ? (
                                                <span className="shrink-0 inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-700 text-[9.5px] font-bold">
                                                    <UserCheck className="w-2.5 h-2.5" /> Agencia
                                                </span>
                                            ) : (
                                                <span className="shrink-0 text-[10px] text-slate-400 font-medium">Normal</span>
                                            )}
                                        </button>
                                    );
                                })
                            )}
                        </div>
                    </div>

                    {/* Right: Scope config */}
                    <div className="md:col-span-8 overflow-y-auto p-5 space-y-4 text-xs">
                        {!selectedCollab ? (
                            <div className="h-full flex items-center justify-center text-slate-400 text-xs">
                                Selecciona un usuario a la izquierda para configurar su Modo Agencia.
                            </div>
                        ) : (
                            <>
                                {/* Master enable toggle */}
                                <label className="flex items-center justify-between gap-3 p-3.5 rounded-xl border border-slate-200 bg-slate-50/70 cursor-pointer">
                                    <div>
                                        <div className="text-xs font-bold text-slate-900">
                                            Activar Modo Agencia para {selectedCollab.full_name || selectedCollab.email}
                                        </div>
                                        <p className="text-[11px] text-slate-500 mt-0.5">
                                            Encierra a este usuario únicamente dentro de Social Media Hub (sin Dashboard, Leads, Clientes, WhatsApp, Facturas, Flyer Studio ni Tokens).
                                        </p>
                                    </div>
                                    <input
                                        type="checkbox"
                                        data-testid="toggle-agency-mode-enabled"
                                        checked={enabled}
                                        onChange={(e) => setEnabled(e.target.checked)}
                                        className="h-5 w-5 rounded border-slate-300 text-[#1D4ED8] focus:ring-[#1D4ED8]"
                                    />
                                </label>

                                {enabled && (
                                    <div className="space-y-4">
                                        {/* 1. Modules (ONLY 3 clean modules — ZERO Flyer Studio) */}
                                        <div className="space-y-2">
                                            <div className="text-[11px] font-bold uppercase tracking-wide text-slate-500">
                                                1. Módulos permitidos (ciclo limpio sin Flyer Studio)
                                            </div>
                                            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                                                {[
                                                    {
                                                        key: 'planning',
                                                        label: 'Planning',
                                                        desc: 'Calendario y lista de sus marcas',
                                                        icon: Calendar,
                                                        checked: canPlanning,
                                                        toggle: () => setCanPlanning((v) => !v),
                                                    },
                                                    {
                                                        key: 'publish',
                                                        label: 'Panel Publicación',
                                                        desc: 'Subir artes/videos y programar',
                                                        icon: Send,
                                                        checked: canPublish,
                                                        toggle: () => setCanPublish((v) => !v),
                                                    },
                                                    {
                                                        key: 'meta',
                                                        label: 'Campañas Meta Ads',
                                                        desc: 'Crear conjuntos, anuncios y medir CPL',
                                                        icon: Megaphone,
                                                        checked: canMetaAds,
                                                        toggle: () => setCanMetaAds((v) => !v),
                                                    },
                                                ].map((mod) => {
                                                    const Icon = mod.icon;
                                                    return (
                                                        <button
                                                            key={mod.key}
                                                            type="button"
                                                            onClick={mod.toggle}
                                                            className={`p-3 rounded-xl border text-left transition cursor-pointer ${
                                                                mod.checked
                                                                    ? 'border-[#1D4ED8] bg-[#EFF6FF]/70'
                                                                    : 'border-slate-200 bg-white hover:bg-slate-50'
                                                            }`}
                                                        >
                                                            <div className="flex items-center justify-between gap-2">
                                                                <span className="inline-flex items-center gap-1.5 font-bold text-slate-900 text-[11.5px]">
                                                                    <Icon className="w-3.5 h-3.5 text-[#1D4ED8]" />
                                                                    {mod.label}
                                                                </span>
                                                                <span
                                                                    className={`w-4 h-4 rounded-full flex items-center justify-center ${
                                                                        mod.checked
                                                                            ? 'bg-[#1D4ED8] text-white'
                                                                            : 'border border-slate-300 bg-white'
                                                                    }`}
                                                                >
                                                                    {mod.checked && <Check className="w-2.5 h-2.5 stroke-[3]" />}
                                                                </span>
                                                            </div>
                                                            <p className="text-[10.5px] text-slate-500 mt-1">{mod.desc}</p>
                                                        </button>
                                                    );
                                                })}
                                            </div>

                                            {canPublish && (
                                                <label className="flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-xl border border-slate-200 bg-white cursor-pointer">
                                                    <div>
                                                        <div className="text-[11px] font-bold text-slate-800">
                                                            Aprobación previa en publicaciones orgánicas
                                                        </div>
                                                        <p className="text-[10.5px] text-slate-500">
                                                            Si lo activas, la agencia solo guarda <strong>borradores</strong> para que un Administrador apruebe y publique.
                                                        </p>
                                                    </div>
                                                    <input
                                                        type="checkbox"
                                                        checked={publishRequiresApproval}
                                                        onChange={(e) => setPublishRequiresApproval(e.target.checked)}
                                                        className="h-4 w-4 rounded border-slate-300 text-[#1D4ED8]"
                                                    />
                                                </label>
                                            )}
                                        </div>

                                        {/* 2. Assigned Brands / Pages */}
                                        <div className="space-y-2">
                                            <div className="text-[11px] font-bold uppercase tracking-wide text-slate-500 flex items-center gap-1.5">
                                                <Building2 className="w-3.5 h-3.5" />
                                                2. Marcas / Páginas autorizadas ({allowedAccountIds.length} cuenta{allowedAccountIds.length === 1 ? '' : 's'})
                                            </div>
                                            {brandGroups.length === 0 ? (
                                                <p className="text-[11px] text-slate-400">
                                                    No hay redes conectadas aún. Conecta primero tus páginas en Cuentas Conectadas.
                                                </p>
                                            ) : (
                                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                                                    {brandGroups.map((brand) => {
                                                        const brandAccIds = brand.accounts
                                                            .filter((a) => a.platform !== 'meta_ads')
                                                            .map((a) => a.id);
                                                        if (brandAccIds.length === 0) return null;
                                                        const allOn = brandAccIds.every((id) => allowedAccountIds.includes(id));
                                                        return (
                                                            <button
                                                                key={brand.id}
                                                                type="button"
                                                                onClick={() => toggleBrandAccounts(brandAccIds)}
                                                                className={`px-3 py-2.5 rounded-xl border text-left flex items-center justify-between gap-2 transition cursor-pointer ${
                                                                    allOn
                                                                        ? 'border-emerald-500 bg-emerald-50/70'
                                                                        : 'border-slate-200 bg-white hover:bg-slate-50'
                                                                }`}
                                                            >
                                                                <div className="min-w-0">
                                                                    <div className="text-[11.5px] font-bold text-slate-900 truncate">
                                                                        {brand.name}
                                                                    </div>
                                                                    <div className="text-[10px] text-slate-500 truncate">
                                                                        {brand.accounts
                                                                            .filter((a) => a.platform !== 'meta_ads')
                                                                            .map((a) => a.platform.toUpperCase())
                                                                            .join(' · ')}
                                                                    </div>
                                                                </div>
                                                                <span
                                                                    className={`w-4 h-4 rounded-full flex items-center justify-center shrink-0 ${
                                                                        allOn
                                                                            ? 'bg-emerald-600 text-white'
                                                                            : 'border border-slate-300 bg-white'
                                                                    }`}
                                                                >
                                                                    {allOn && <Check className="w-2.5 h-2.5 stroke-[3]" />}
                                                                </span>
                                                            </button>
                                                        );
                                                    })}
                                                </div>
                                            )}
                                        </div>

                                        {/* 3. Meta Ads Campaign Scope & Budget Cap */}
                                        {canMetaAds && (
                                            <div className="space-y-3 rounded-xl border border-slate-200 bg-slate-50/60 p-3.5">
                                                <div className="text-[11px] font-bold uppercase tracking-wide text-slate-600">
                                                    3. Alcance de Campañas Meta y Tope Diario
                                                </div>

                                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                                                    <button
                                                        type="button"
                                                        onClick={() => setCampaignScope('own_and_assigned')}
                                                        className={`p-2.5 rounded-xl border text-left transition cursor-pointer ${
                                                            campaignScope === 'own_and_assigned'
                                                                ? 'border-[#1D4ED8] bg-white shadow-2xs'
                                                                : 'border-slate-200 bg-white/60 text-slate-500'
                                                        }`}
                                                    >
                                                        <div className="text-[11px] font-bold text-slate-900">
                                                            Solo sus campañas + asignadas (Recomendado)
                                                        </div>
                                                        <div className="text-[10px] text-slate-500 mt-0.5">
                                                            Tus campañas internas permanecen 100% ocultas para la agencia.
                                                        </div>
                                                    </button>
                                                    <button
                                                        type="button"
                                                        onClick={() => setCampaignScope('all_account')}
                                                        className={`p-2.5 rounded-xl border text-left transition cursor-pointer ${
                                                            campaignScope === 'all_account'
                                                                ? 'border-[#1D4ED8] bg-white shadow-2xs'
                                                                : 'border-slate-200 bg-white/60 text-slate-500'
                                                        }`}
                                                    >
                                                        <div className="text-[11px] font-bold text-slate-900">
                                                            Todas las campañas de la cuenta
                                                        </div>
                                                        <div className="text-[10px] text-slate-500 mt-0.5">
                                                            Útil si la agencia administra el 100% de la cuenta publicitaria.
                                                        </div>
                                                    </button>
                                                </div>

                                                {campaignScope === 'own_and_assigned' && campaigns.length > 0 && (
                                                    <div className="space-y-1.5">
                                                        <div className="text-[10.5px] font-semibold text-slate-700">
                                                            Campañas existentes que quieres asignarles ({assignedCampaignIds.length}):
                                                        </div>
                                                        <div className="max-h-36 overflow-y-auto rounded-lg border border-slate-200 bg-white divide-y divide-slate-100">
                                                            {campaigns.map((camp) => {
                                                                const picked = assignedCampaignIds.includes(camp.campaign_id);
                                                                return (
                                                                    <label
                                                                        key={camp.campaign_id}
                                                                        className="px-3 py-2 flex items-center justify-between gap-2 hover:bg-slate-50 cursor-pointer"
                                                                    >
                                                                        <div className="min-w-0">
                                                                            <div className="text-[11px] font-semibold text-slate-800 truncate">
                                                                                {camp.campaign_name}
                                                                            </div>
                                                                            <div className="text-[10px] text-slate-400">
                                                                                ID {camp.campaign_id} · {camp.normalized_status === 'active' ? 'Activa' : 'Pausada'}
                                                                            </div>
                                                                        </div>
                                                                        <input
                                                                            type="checkbox"
                                                                            checked={picked}
                                                                            onChange={() => toggleCampaignAssign(camp.campaign_id)}
                                                                            className="h-4 w-4 rounded border-slate-300 text-[#1D4ED8]"
                                                                        />
                                                                    </label>
                                                                );
                                                            })}
                                                        </div>
                                                    </div>
                                                )}

                                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                                    <div>
                                                        <label className="block text-[10.5px] font-semibold text-slate-700 mb-1">
                                                            Tope máximo diario por conjunto (USD)
                                                        </label>
                                                        <div className="relative">
                                                            <span className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400 font-bold">$</span>
                                                            <input
                                                                type="number"
                                                                min={2}
                                                                max={500}
                                                                step={1}
                                                                value={maxDailyBudgetUsd}
                                                                onChange={(e) => setMaxDailyBudgetUsd(e.target.value)}
                                                                placeholder="Sin tope (máx. $500)"
                                                                className="w-full pl-6 pr-3 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-bold text-slate-900"
                                                            />
                                                        </div>
                                                    </div>
                                                    <div>
                                                        <label className="block text-[10.5px] font-semibold text-slate-700 mb-1">
                                                            Nota interna (opcional)
                                                        </label>
                                                        <input
                                                            type="text"
                                                            value={notes}
                                                            onChange={(e) => setNotes(e.target.value)}
                                                            placeholder="Ej. Agencia Pablo · Solo ERP/SIPLE"
                                                            className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-xs text-slate-800"
                                                        />
                                                    </div>
                                                </div>
                                            </div>
                                        )}

                                        {/* Privacy banner */}
                                        <div className="rounded-xl bg-slate-900 text-slate-200 px-3.5 py-2.5 text-[10.5px] leading-relaxed">
                                            <strong className="text-white">Blindaje automático activo:</strong> Este usuario nunca verá teléfonos, nombres de prospectos, ventas, ROI, CAPI, Guardrails globales, Flyer Studio, Tokens OAuth ni el menú del CRM.
                                        </div>
                                    </div>
                                )}
                            </>
                        )}
                    </div>
                </div>

                {/* Footer */}
                <div className="px-6 py-3.5 border-t border-slate-200 bg-slate-50 flex items-center justify-between gap-3">
                    <div>
                        {selectedUserId && rowByUserId.has(selectedUserId) && (
                            <button
                                type="button"
                                disabled={saving}
                                onClick={handleRevoke}
                                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-rose-600 hover:bg-rose-50 text-xs font-semibold cursor-pointer"
                            >
                                <Trash2 className="w-3.5 h-3.5" /> Revocar acceso Agencia
                            </button>
                        )}
                    </div>
                    <div className="flex items-center gap-2">
                        <button
                            type="button"
                            onClick={onClose}
                            className="px-4 py-2 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                        >
                            Cerrar
                        </button>
                        <button
                            type="button"
                            disabled={saving || !selectedUserId}
                            onClick={handleSave}
                            data-testid="btn-save-agency-access"
                            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#1D4ED8] hover:bg-[#1E40AF] text-white text-xs font-bold cursor-pointer disabled:opacity-50"
                        >
                            {saving && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                            Guardar configuración
                        </button>
                    </div>
                </div>
            </div>
        </div>
    );
}
