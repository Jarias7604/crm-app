import { useEffect, useMemo, useState } from 'react';
import {
    Building2,
    Calendar,
    Check,
    ExternalLink,
    Loader2,
    Megaphone,
    Search,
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
    const [collabQuery, setCollabQuery] = useState('');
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
    const filteredCollaborators = useMemo(() => {
        const q = collabQuery.trim().toLowerCase();
        if (!q) return collaborators;
        return collaborators.filter(
            (c) =>
                (c.full_name || '').toLowerCase().includes(q) ||
                c.email.toLowerCase().includes(q),
        );
    }, [collaborators, collabQuery]);

    const applyPreset = (preset: 'integral' | 'media_buyer' | 'community') => {
        if (preset === 'integral') {
            setCanPlanning(true);
            setCanPublish(true);
            setCanMetaAds(true);
            setPublishRequiresApproval(true);
        } else if (preset === 'media_buyer') {
            setCanPlanning(false);
            setCanPublish(false);
            setCanMetaAds(true);
            setPublishRequiresApproval(false);
        } else {
            setCanPlanning(true);
            setCanPublish(true);
            setCanMetaAds(false);
            setPublishRequiresApproval(true);
        }
    };

    const activePreset: 'integral' | 'media_buyer' | 'community' | null =
        canPlanning && canPublish && canMetaAds
            ? 'integral'
            : !canPlanning && !canPublish && canMetaAds
            ? 'media_buyer'
            : canPlanning && canPublish && !canMetaAds
            ? 'community'
            : null;

    const enabledModulesCount = (canPlanning ? 1 : 0) + (canPublish ? 1 : 0) + (canMetaAds ? 1 : 0);
    const summaryParts = useMemo(() => {
        if (!enabled) return ['Modo Agencia desactivado'];
        const parts: string[] = [
            `${enabledModulesCount} módulo${enabledModulesCount === 1 ? '' : 's'}`,
            `${allowedAccountIds.length} cuenta${allowedAccountIds.length === 1 ? '' : 's'}`,
        ];
        if (canMetaAds) {
            parts.push(
                campaignScope === 'all_account'
                    ? 'Todas las campañas'
                    : `${assignedCampaignIds.length} asignada${assignedCampaignIds.length === 1 ? '' : 's'} + propias`,
            );
            if (maxDailyBudgetUsd.trim()) parts.push(`Tope $${maxDailyBudgetUsd.trim()}/día`);
        }
        if (canPublish && publishRequiresApproval) parts.push('Solo borradores');
        return parts;
    }, [
        enabled,
        enabledModulesCount,
        allowedAccountIds.length,
        canMetaAds,
        campaignScope,
        assignedCampaignIds.length,
        maxDailyBudgetUsd,
        canPublish,
        publishRequiresApproval,
    ]);

    if (!open) return null;

    return (
        <div
            data-testid="social-agency-access-modal"
            className="fixed inset-0 z-50 bg-slate-900/45 backdrop-blur-[2px] flex items-center justify-center p-4"
        >
            <div className="bg-white rounded-2xl border border-slate-200/90 shadow-2xl w-full max-w-4xl max-h-[90vh] flex flex-col overflow-hidden">
                {/* Executive Light Header */}
                <div className="px-6 py-4 bg-white border-b border-slate-200 flex items-center justify-between gap-4 relative overflow-hidden">
                    <div className="absolute inset-x-0 top-0 h-[2.5px] bg-gradient-to-r from-[#032D60] via-[#0176D3] to-[#0176D3]/30" />
                    <div className="flex items-start gap-3 min-w-0">
                        <div className="w-9 h-9 rounded-xl bg-[#EEF5FC] border border-[#C6DEF7] text-[#0176D3] flex items-center justify-center shrink-0 mt-0.5">
                            <ShieldCheck className="w-4 h-4" />
                        </div>
                        <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-2">
                                <h3 className="text-[15px] font-bold tracking-tight text-[#032D60]">
                                    Acceso Agencias
                                </h3>
                                <span className="text-[11px] font-medium text-slate-400">·</span>
                                <span className="text-xs font-medium text-slate-500">
                                    Social Media Hub y Meta Ads
                                </span>
                                {activeAgencyCount > 0 && (
                                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-50 border border-emerald-200/80 text-emerald-700 text-[10.5px] font-semibold">
                                        <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                                        {activeAgencyCount} activa{activeAgencyCount === 1 ? '' : 's'}
                                    </span>
                                )}
                            </div>
                            <p className="text-[11.5px] text-slate-500 mt-0.5">
                                Asigna marcas, módulos (sin Flyer Studio), campañas y tope diario. Clientes, teléfonos y ventas permanecen siempre bloqueados.
                            </p>
                        </div>
                    </div>
                    <button
                        type="button"
                        onClick={onClose}
                        aria-label="Cerrar"
                        className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700 transition cursor-pointer shrink-0"
                    >
                        <X className="w-4 h-4" />
                    </button>
                </div>

                {/* Body */}
                <div className="flex-1 overflow-hidden grid grid-cols-1 md:grid-cols-12">
                    {/* Left: Collaborators list */}
                    <div className="md:col-span-4 border-b md:border-b-0 md:border-r border-slate-200 bg-slate-50/70 flex flex-col overflow-hidden">
                        <div className="px-4 py-3 border-b border-slate-200/80 space-y-2.5 bg-white/60">
                            <div className="flex items-center justify-between gap-2">
                                <span className="text-[11px] font-bold uppercase tracking-wide text-slate-500 flex items-center gap-1.5">
                                    <Users className="w-3.5 h-3.5" /> Usuarios ({collaborators.length})
                                </span>
                                <Link
                                    to="/company/team"
                                    onClick={onClose}
                                    className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#0176D3] hover:text-[#0160AC] hover:underline"
                                >
                                    + Invitar <ExternalLink className="w-3 h-3" />
                                </Link>
                            </div>
                            {collaborators.length > 3 && (
                                <div className="relative">
                                    <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                                    <input
                                        type="text"
                                        value={collabQuery}
                                        onChange={(e) => setCollabQuery(e.target.value)}
                                        placeholder="Buscar por nombre o correo…"
                                        className="w-full pl-8 pr-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-[11.5px] text-slate-800 placeholder:text-slate-400 focus:outline-none focus:border-[#0176D3]"
                                    />
                                </div>
                            )}
                        </div>

                        <div className="flex-1 overflow-y-auto divide-y divide-slate-200/60">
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
                            ) : filteredCollaborators.length === 0 ? (
                                <div className="p-5 text-center text-[11.5px] text-slate-400">
                                    Sin coincidencias para "{collabQuery}".
                                </div>
                            ) : (
                                filteredCollaborators.map((c) => {
                                    const row = rowByUserId.get(c.id);
                                    const isActive = Boolean(row?.enabled);
                                    const selected = selectedUserId === c.id;
                                    return (
                                        <button
                                            key={c.id}
                                            type="button"
                                            onClick={() => handleSelectUser(c.id)}
                                            className={`w-full px-4 py-2.5 text-left transition cursor-pointer flex items-center justify-between gap-2 ${
                                                selected
                                                    ? 'bg-white border-l-[3px] border-l-[#0176D3] shadow-[inset_0_1px_0_rgba(3,45,96,0.03)]'
                                                    : 'border-l-[3px] border-l-transparent hover:bg-white/75'
                                            }`}
                                        >
                                            <div className="min-w-0">
                                                <div className="text-xs font-semibold text-slate-900 truncate">
                                                    {c.full_name || c.email.split('@')[0]}
                                                </div>
                                                <div className="text-[10.5px] text-slate-500 truncate">{c.email}</div>
                                            </div>
                                            {isActive ? (
                                                <span className="shrink-0 inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-700 text-[9.5px] font-semibold">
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
                    <div className="md:col-span-8 overflow-y-auto p-5 space-y-3.5 text-xs bg-white">
                        {!selectedCollab ? (
                            <div className="h-full flex items-center justify-center text-slate-400 text-xs">
                                Selecciona un usuario a la izquierda para configurar su Modo Agencia.
                            </div>
                        ) : (
                            <>
                                {/* Master enable toggle */}
                                <label className="flex items-center justify-between gap-3 px-4 py-3 rounded-xl border border-slate-200 bg-slate-50/75 hover:bg-slate-50 transition cursor-pointer">
                                    <div className="min-w-0">
                                        <div className="text-xs font-bold text-slate-900 truncate">
                                            Activar Modo Agencia para {selectedCollab.full_name || selectedCollab.email}
                                        </div>
                                        <p className="text-[11px] text-slate-500 mt-0.5 leading-snug">
                                            Aísla al usuario dentro de Social Media Hub (sin Dashboard, Leads, Clientes, WhatsApp, Facturas, Flyer Studio ni Tokens).
                                        </p>
                                    </div>
                                    <span className="relative inline-flex items-center shrink-0">
                                        <input
                                            type="checkbox"
                                            data-testid="toggle-agency-mode-enabled"
                                            checked={enabled}
                                            onChange={(e) => setEnabled(e.target.checked)}
                                            className="sr-only peer"
                                        />
                                        <span className="w-10 h-5.5 rounded-full bg-slate-300 peer-checked:bg-[#0176D3] transition-colors flex items-center px-0.5">
                                            <span
                                                className={`w-4.5 h-4.5 rounded-full bg-white shadow-xs transition-transform ${
                                                    enabled ? 'translate-x-4.5' : 'translate-x-0'
                                                }`}
                                            />
                                        </span>
                                    </span>
                                </label>

                                {enabled && (
                                    <div className="space-y-3.5">
                                        {/* Quick 1-click Role Presets */}
                                        <div className="flex flex-wrap items-center justify-between gap-2 pb-1 border-b border-slate-100">
                                            <span className="text-[10.5px] font-bold uppercase tracking-wider text-slate-400">
                                                Plantillas rápidas
                                            </span>
                                            <div className="flex flex-wrap items-center gap-1.5">
                                                {[
                                                    { id: 'integral' as const, label: 'Agencia Integral' },
                                                    { id: 'media_buyer' as const, label: 'Solo Media Buyer' },
                                                    { id: 'community' as const, label: 'Solo Community' },
                                                ].map((p) => (
                                                    <button
                                                        key={p.id}
                                                        type="button"
                                                        onClick={() => applyPreset(p.id)}
                                                        className={`px-2.5 py-1 rounded-lg border text-[11px] font-semibold transition cursor-pointer ${
                                                            activePreset === p.id
                                                                ? 'border-[#0176D3] bg-[#EEF5FC] text-[#032D60]'
                                                                : 'border-slate-200 bg-white text-slate-600 hover:border-slate-300 hover:bg-slate-50'
                                                        }`}
                                                    >
                                                        {p.label}
                                                    </button>
                                                ))}
                                            </div>
                                        </div>

                                        {/* 1. Modules (ONLY 3 clean modules — ZERO Flyer Studio) */}
                                        <div className="space-y-2">
                                            <div className="text-[11px] font-bold uppercase tracking-wide text-slate-500">
                                                1. Módulos permitidos (ciclo limpio sin Flyer Studio)
                                            </div>
                                            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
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
                                                        desc: 'Crear conjuntos, anuncios y CPL',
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
                                                            className={`p-2.5 rounded-xl border text-left transition cursor-pointer ${
                                                                mod.checked
                                                                    ? 'border-[#0176D3]/80 bg-[#EEF5FC]/70'
                                                                    : 'border-slate-200 bg-white hover:bg-slate-50'
                                                            }`}
                                                        >
                                                            <div className="flex items-center justify-between gap-2">
                                                                <span className="inline-flex items-center gap-1.5 font-semibold text-[#032D60] text-[11.5px]">
                                                                    <Icon className={`w-3.5 h-3.5 ${mod.checked ? 'text-[#0176D3]' : 'text-slate-400'}`} />
                                                                    {mod.label}
                                                                </span>
                                                                <span
                                                                    className={`w-4 h-4 rounded-full flex items-center justify-center shrink-0 ${
                                                                        mod.checked
                                                                            ? 'bg-[#0176D3] text-white'
                                                                            : 'border border-slate-300 bg-white'
                                                                    }`}
                                                                >
                                                                    {mod.checked && <Check className="w-2.5 h-2.5 stroke-[3]" />}
                                                                </span>
                                                            </div>
                                                            <p className="text-[10.5px] text-slate-500 mt-1 leading-snug">{mod.desc}</p>
                                                        </button>
                                                    );
                                                })}
                                            </div>

                                            {canPublish && (
                                                <label className="flex items-center justify-between gap-3 px-3.5 py-2 rounded-xl border border-slate-200 bg-slate-50/40 hover:bg-slate-50 transition cursor-pointer">
                                                    <div>
                                                        <div className="text-[11px] font-semibold text-slate-800">
                                                            Aprobación previa en publicaciones orgánicas
                                                        </div>
                                                        <p className="text-[10.5px] text-slate-500">
                                                            La agencia guarda únicamente <strong>borradores</strong>; un Administrador aprueba y publica desde Planning.
                                                        </p>
                                                    </div>
                                                    <span className="relative inline-flex items-center shrink-0">
                                                        <input
                                                            type="checkbox"
                                                            checked={publishRequiresApproval}
                                                            onChange={(e) => setPublishRequiresApproval(e.target.checked)}
                                                            className="sr-only peer"
                                                        />
                                                        <span className="w-8.5 h-4.5 rounded-full bg-slate-300 peer-checked:bg-[#0176D3] transition-colors flex items-center px-0.5">
                                                            <span
                                                                className={`w-3.5 h-3.5 rounded-full bg-white shadow-xs transition-transform ${
                                                                    publishRequiresApproval ? 'translate-x-4' : 'translate-x-0'
                                                                }`}
                                                            />
                                                        </span>
                                                    </span>
                                                </label>
                                            )}
                                        </div>

                                        {/* 2. Assigned Brands / Pages */}
                                        <div className="space-y-1.5">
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
                                                                className={`px-3 py-2 rounded-xl border text-left flex items-center justify-between gap-2 transition cursor-pointer ${
                                                                    allOn
                                                                        ? 'border-emerald-500/80 bg-emerald-50/60'
                                                                        : 'border-slate-200 bg-white hover:bg-slate-50'
                                                                }`}
                                                            >
                                                                <div className="min-w-0">
                                                                    <div className="text-[11.5px] font-semibold text-slate-900 truncate">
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
                                            <div className="space-y-2.5 rounded-xl border border-slate-200 bg-slate-50/55 p-3.5">
                                                <div className="text-[11px] font-bold uppercase tracking-wide text-slate-600">
                                                    3. Alcance de Campañas Meta y Tope Diario
                                                </div>

                                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                                                    <button
                                                        type="button"
                                                        onClick={() => setCampaignScope('own_and_assigned')}
                                                        className={`p-2.5 rounded-xl border text-left transition cursor-pointer ${
                                                            campaignScope === 'own_and_assigned'
                                                                ? 'border-[#0176D3] bg-white shadow-2xs'
                                                                : 'border-slate-200 bg-white/60 text-slate-500 hover:bg-white'
                                                        }`}
                                                    >
                                                        <div className="text-[11px] font-semibold text-slate-900">
                                                            Solo sus campañas + asignadas
                                                        </div>
                                                        <div className="text-[10px] text-slate-500 mt-0.5">
                                                            Tus campañas internas permanecen 100% ocultas.
                                                        </div>
                                                    </button>
                                                    <button
                                                        type="button"
                                                        onClick={() => setCampaignScope('all_account')}
                                                        className={`p-2.5 rounded-xl border text-left transition cursor-pointer ${
                                                            campaignScope === 'all_account'
                                                                ? 'border-[#0176D3] bg-white shadow-2xs'
                                                                : 'border-slate-200 bg-white/60 text-slate-500 hover:bg-white'
                                                        }`}
                                                    >
                                                        <div className="text-[11px] font-semibold text-slate-900">
                                                            Todas las campañas de la cuenta
                                                        </div>
                                                        <div className="text-[10px] text-slate-500 mt-0.5">
                                                            Para agencias que gestionan toda la cuenta.
                                                        </div>
                                                    </button>
                                                </div>

                                                {campaignScope === 'own_and_assigned' && campaigns.length > 0 && (
                                                    <div className="space-y-1.5">
                                                        <div className="text-[10.5px] font-semibold text-slate-700">
                                                            Campañas existentes asignadas ({assignedCampaignIds.length}):
                                                        </div>
                                                        <div className="max-h-32 overflow-y-auto rounded-lg border border-slate-200 bg-white divide-y divide-slate-100">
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
                                                                            className="h-4 w-4 rounded border-slate-300 text-[#0176D3] focus:ring-[#0176D3]"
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
                                                                className="w-full pl-6 pr-3 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-bold text-slate-900 focus:outline-none focus:border-[#0176D3]"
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
                                                            placeholder="Ej. Agencia externa · Solo ERP/SIPLE"
                                                            className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-xs text-slate-800 focus:outline-none focus:border-[#0176D3]"
                                                        />
                                                    </div>
                                                </div>
                                            </div>
                                        )}

                                        {/* Subtle Executive Privacy Notice */}
                                        <div className="flex items-start gap-2.5 rounded-xl bg-slate-50 border border-slate-200/90 px-3.5 py-2.5 text-[10.5px] text-slate-600 leading-relaxed">
                                            <ShieldCheck className="w-4 h-4 text-slate-500 shrink-0 mt-0.5" />
                                            <span>
                                                <strong className="text-slate-900">Blindaje automático activo:</strong> nunca verá teléfonos, nombres de prospectos, ventas, ROI, CAPI, Guardrails, Flyer Studio, Tokens OAuth ni el menú del CRM.
                                            </span>
                                        </div>
                                    </div>
                                )}
                            </>
                        )}
                    </div>
                </div>

                {/* Footer with Live Access Summary */}
                <div className="px-6 py-3 border-t border-slate-200 bg-slate-50/90 flex flex-wrap items-center justify-between gap-3">
                    <div className="flex flex-wrap items-center gap-2 min-w-0">
                        {selectedUserId && rowByUserId.has(selectedUserId) && (
                            <button
                                type="button"
                                disabled={saving}
                                onClick={handleRevoke}
                                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-rose-600 hover:bg-rose-50 text-xs font-semibold cursor-pointer"
                            >
                                <Trash2 className="w-3.5 h-3.5" /> Revocar
                            </button>
                        )}
                        {selectedCollab && (
                            <span className="hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white border border-slate-200/90 text-[10.5px] font-medium text-slate-600 truncate">
                                {summaryParts.join(' · ')}
                            </span>
                        )}
                    </div>
                    <div className="flex items-center gap-2">
                        <button
                            type="button"
                            onClick={onClose}
                            className="px-3.5 py-2 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                        >
                            Cerrar
                        </button>
                        <button
                            type="button"
                            disabled={saving || !selectedUserId}
                            onClick={handleSave}
                            data-testid="btn-save-agency-access"
                            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#032D60] hover:bg-[#022249] text-white text-xs font-semibold cursor-pointer disabled:opacity-50 transition shadow-2xs"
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
