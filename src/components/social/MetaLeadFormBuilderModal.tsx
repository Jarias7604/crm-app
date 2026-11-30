import { useEffect, useState } from 'react';
import {
    AlertTriangle,
    CheckCircle2,
    Loader2,
    Lock,
    Smartphone,
    Sparkles,
    X,
} from 'lucide-react';
import toast from 'react-hot-toast';
import {
    metaAdsService,
    type MetaLeadFormFieldInput,
    type MetaLeadFormOption,
} from '../../services/social/metaAdsService';
import { InfoHint } from '../InfoHint';
import { initiateMetaAdsOAuth } from './SocialBrandKit';

interface MetaLeadFormBuilderModalProps {
    open: boolean;
    companyId: string;
    adAccountId?: string;
    pageId: string;
    pageName: string;
    hasLeadsPermission: boolean;
    onClose: () => void;
    onCreated: (form: MetaLeadFormOption) => void;
    onRequirePermission?: () => void;
    onRequireTos?: () => void;
}

type StandardMetaKey = 'FULL_NAME' | 'PHONE' | 'EMAIL' | 'COMPANY_NAME' | 'JOB_TITLE' | 'CITY';
type CustomCrmKey =
    | 'rubro_industria'
    | 'facturas_anuales'
    | 'metodo_actual'
    | 'punto_de_mejora'
    | 'urgencia_de_proyecto'
    | 'proyectos_disponibles'
    | 'comentarios';

interface StandardFieldCatalogItem {
    meta_type: StandardMetaKey;
    label: string;
    crmTarget: string;
    hint: string;
    previewPlaceholder: string;
}

interface CustomFieldCatalogItem {
    key: CustomCrmKey;
    shortName: string;
    defaultLabel: string;
    crmTarget: string;
    hint: string;
    defaultOptions: string;
    isOpenText?: boolean;
}

const STANDARD_FIELDS: StandardFieldCatalogItem[] = [
    {
        meta_type: 'FULL_NAME',
        label: 'Nombre completo',
        crmTarget: 'Nombre',
        hint: 'Meta lo rellena automáticamente desde el perfil del cliente. Obligatorio por defecto (puedes cambiarlo a Opcional haciendo clic en su etiqueta).',
        previewPlaceholder: 'Carlos Méndez',
    },
    {
        meta_type: 'PHONE',
        label: 'WhatsApp / Teléfono',
        crmTarget: 'WhatsApp',
        hint: 'Necesario para que el Calificador IA escriba al cliente en minutos. Obligatorio por defecto (puedes cambiarlo haciendo clic en su etiqueta).',
        previewPlaceholder: '+503 7890-1234',
    },
    {
        meta_type: 'EMAIL',
        label: 'Correo electrónico',
        crmTarget: 'Email',
        hint: 'Obligatorio por defecto para asegurar envío de cotizaciones PDF, contratos y deduplicación en /leads. Puedes hacerlo opcional si buscas menor fricción.',
        previewPlaceholder: 'carlos@empresa.com',
    },
    {
        meta_type: 'COMPANY_NAME',
        label: 'Empresa o negocio',
        crmTarget: 'Empresa',
        hint: 'Te dice al instante si escribe desde un negocio real y filtra curiosos personales. Recomendado en B2B.',
        previewPlaceholder: 'Distribuidora Méndez S.A.',
    },
    {
        meta_type: 'JOB_TITLE',
        label: 'Cargo o puesto',
        crmTarget: 'Cargo',
        hint: 'Permite detectar si quien llena es Dueño / Gerente (alta prioridad de cierre) o empleado operativo.',
        previewPlaceholder: 'Gerente General',
    },
    {
        meta_type: 'CITY',
        label: 'Ciudad / Departamento',
        crmTarget: 'Ciudad',
        hint: 'Ayuda cuando asignas asesores de campo o rutas por zona geográfica.',
        previewPlaceholder: 'San Salvador',
    },
];

const ERP_URGENCY_LABEL = '¿Cuándo te gustaría implementar un sistema ERP?';
const SIPLE_URGENCY_LABEL = '¿Cuándo te gustaría implementar un sistema SIPLE?';

const CUSTOM_CRM_FIELDS: CustomFieldCatalogItem[] = [
    {
        key: 'rubro_industria',
        shortName: 'Rubro / Industria',
        defaultLabel: '¿A qué rubro o industria pertenece tu negocio?',
        crmTarget: 'Industria',
        hint: 'Mapea automáticamente el sector exacto del prospecto en el CRM (Comercio, Mayoristas, Alimentos, Servicios, Manufactura).',
        defaultOptions: [
            'Comercio y tiendas',
            'Distribución y ventas al por mayor',
            'Restaurantes y alimentos',
            'Servicios profesionales',
            'Manufactura e industria',
            'Otro',
        ].join('\n'),
    },
    {
        key: 'facturas_anuales',
        shortName: 'Facturas anuales / Volumen',
        defaultLabel: '¿Cuántas facturas o documentos emite tu empresa aproximadamente al año?',
        crmTarget: 'Facturas Anuales',
        hint: 'Ayuda al asesor y al Calificador IA a cotizar desde el inicio el plan correcto según el volumen DTE anual.',
        defaultOptions: [
            'Menos de 500',
            'De 500 a 2,000',
            'De 2,001 a 5,000',
            'De 5,001 a 10,000',
            'Más de 10,000',
            'No conozco el dato exacto',
        ].join('\n'),
    },
    {
        key: 'metodo_actual',
        shortName: 'Método de gestión actual',
        defaultLabel: '¿Cómo gestionas actualmente las operaciones de tu negocio?',
        crmTarget: 'Gestión Actual',
        hint: 'Revela si migra de Excel/papel o de otro sistema propio o arrendado para preparar la demostración exacta.',
        defaultOptions: [
            'Manualmente (Excel, papel, etc.)',
            'Con un sistema propio',
            'Con un sistema contratado o arrendado',
            'Combinamos procesos manuales y digitales',
        ].join('\n'),
    },
    {
        key: 'punto_de_mejora',
        shortName: 'Punto de mejora (Dolor)',
        defaultLabel: '¿Qué área de tu negocio te interesa mejorar principalmente?',
        crmTarget: 'Dolor + IA',
        hint: 'Dispara el argumento exacto del Calificador IA según la necesidad real (Facturación electrónica, Inventarios, Ventas/Compras o Contabilidad).',
        defaultOptions: [
            'Facturación electrónica',
            'Inventarios y productos',
            'Ventas y compras',
            'Contabilidad y finanzas',
            'Control integral del negocio',
        ].join('\n'),
    },
    {
        key: 'urgencia_de_proyecto',
        shortName: 'Urgencia del proyecto',
        defaultLabel: ERP_URGENCY_LABEL,
        crmTarget: 'Prioridad IA',
        hint: 'Prioriza automáticamente como Altísima o Alta en /leads a quienes responden Lo antes posible y alerta a tu equipo.',
        defaultOptions: [
            'Lo antes posible',
            'En los próximos 1 a 3 meses',
            'En los próximos 3 a 6 meses',
            'Por ahora solo estoy buscando información',
        ].join('\n'),
    },
    {
        key: 'proyectos_disponibles',
        shortName: 'Proyectos disponibles (SIPLE)',
        defaultLabel: '¿Cuántos proyectos de lotificación tienes disponibles?',
        crmTarget: 'Proyectos SIPLE',
        hint: 'Campo específico para campañas SIPLE / inmobiliarias: detecta automáticamente el producto SIPLE y su escala de lotificaciones.',
        defaultOptions: [
            '1 a 3 proyectos',
            '4 a 6 proyectos',
            '7 a 9 proyectos',
            '10 a 15 proyectos',
            'Más de 15 proyectos',
        ].join('\n'),
    },
    {
        key: 'comentarios',
        shortName: 'Comentarios adicionales',
        defaultLabel: '¿Algo más que debamos saber para tu demo?',
        crmTarget: 'Notas CRM',
        hint: 'Pregunta abierta opcional. Recomendamos activarla solo cuando necesites alto filtro para no frenar el envío en celular.',
        defaultOptions: '',
        isOpenText: true,
    },
];

type PresetId = 'erp_google_sheet' | 'siple_lotificacion' | 'b2b_agile' | 'fast_volume';

const PRESETS: Record<
    PresetId,
    {
        label: string;
        badge?: string;
        description: string;
        standard: Record<StandardMetaKey, boolean>;
        custom: Record<CustomCrmKey, boolean>;
    }
> = {
    erp_google_sheet: {
        label: 'ERP Completo (Sheet)',
        badge: 'Recomendado',
        description: 'Copia exacta de las 10 preguntas probadas de tu Google Sheet ERP (5 contacto + 5 calificación).',
        standard: {
            FULL_NAME: true,
            PHONE: true,
            EMAIL: true,
            COMPANY_NAME: true,
            JOB_TITLE: true,
            CITY: false,
        },
        custom: {
            rubro_industria: true,
            facturas_anuales: true,
            metodo_actual: true,
            punto_de_mejora: true,
            urgencia_de_proyecto: true,
            proyectos_disponibles: false,
            comentarios: false,
        },
    },
    siple_lotificacion: {
        label: 'SIPLE Lotificaciones',
        description: 'Copia exacta de los 8 campos probados de SIPLE para lotificaciones e inmobiliarias.',
        standard: {
            FULL_NAME: true,
            PHONE: true,
            EMAIL: true,
            COMPANY_NAME: true,
            JOB_TITLE: true,
            CITY: false,
        },
        custom: {
            rubro_industria: false,
            facturas_anuales: false,
            metodo_actual: true,
            punto_de_mejora: false,
            urgencia_de_proyecto: true,
            proyectos_disponibles: true,
            comentarios: false,
        },
    },
    b2b_agile: {
        label: 'B2B Ágil',
        description: 'Versión más liviana con datos clave + dolor principal + urgencia.',
        standard: {
            FULL_NAME: true,
            PHONE: true,
            EMAIL: true,
            COMPANY_NAME: true,
            JOB_TITLE: false,
            CITY: false,
        },
        custom: {
            rubro_industria: false,
            facturas_anuales: false,
            metodo_actual: false,
            punto_de_mejora: true,
            urgencia_de_proyecto: true,
            proyectos_disponibles: false,
            comentarios: false,
        },
    },
    fast_volume: {
        label: 'Rápido',
        description: 'Solo los 3 datos de contacto obligatorios (Nombre, WhatsApp y Correo) para máximo volumen.',
        standard: {
            FULL_NAME: true,
            PHONE: true,
            EMAIL: true,
            COMPANY_NAME: false,
            JOB_TITLE: false,
            CITY: false,
        },
        custom: {
            rubro_industria: false,
            facturas_anuales: false,
            metodo_actual: false,
            punto_de_mejora: false,
            urgencia_de_proyecto: false,
            proyectos_disponibles: false,
            comentarios: false,
        },
    },
};

const DEFAULT_STANDARD_REQUIRED: Record<StandardMetaKey, boolean> = {
    FULL_NAME: true,
    PHONE: true,
    EMAIL: true,
    COMPANY_NAME: false,
    JOB_TITLE: false,
    CITY: false,
};

const DEFAULT_CUSTOM_REQUIRED: Record<CustomCrmKey, boolean> = {
    rubro_industria: true,
    facturas_anuales: true,
    metodo_actual: true,
    punto_de_mejora: true,
    urgencia_de_proyecto: true,
    proyectos_disponibles: true,
    comentarios: false,
};

function parseLineOptions(raw: string): string[] {
    return String(raw || '')
        .split(/\r?\n|;/)
        .map((o) => o.trim())
        .filter(Boolean)
        .slice(0, 12);
}

function ToggleSwitch({
    checked,
    disabled,
    label,
    title,
    onChange,
}: {
    checked: boolean;
    disabled?: boolean;
    label: string;
    title?: string;
    onChange: (next: boolean) => void;
}) {
    return (
        <button
            type="button"
            role="switch"
            aria-checked={checked}
            aria-label={label}
            title={title}
            disabled={disabled}
            onClick={() => !disabled && onChange(!checked)}
            className={`relative inline-flex h-5 w-10 shrink-0 items-center rounded-full transition-colors focus:outline-none ${
                disabled
                    ? 'bg-emerald-500/80 cursor-not-allowed'
                    : checked
                    ? 'bg-[#1D4ED8] cursor-pointer'
                    : 'bg-slate-200 hover:bg-slate-300 cursor-pointer'
            }`}
        >
            <span
                className={`inline-block h-4 w-4 transform rounded-full bg-white shadow transition-transform ${
                    checked ? 'translate-x-5' : 'translate-x-0.5'
                }`}
            />
        </button>
    );
}

function RequiredBadgeButton({
    required,
    onToggle,
}: {
    required: boolean;
    onToggle: () => void;
}) {
    return (
        <button
            type="button"
            onClick={onToggle}
            title={
                required
                    ? 'Campo obligatorio · Clic para cambiarlo a Opcional'
                    : 'Campo opcional · Clic para hacerlo Obligatorio'
            }
            className={`inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded border text-[10px] font-semibold transition cursor-pointer ${
                required
                    ? 'bg-emerald-50 border-emerald-200 text-emerald-700 hover:bg-emerald-100/70'
                    : 'bg-white border-slate-200 text-slate-500 hover:text-slate-700 hover:bg-slate-50'
            }`}
        >
            {required && <Lock className="w-2.5 h-2.5" />}
            <span>{required ? 'Obligatorio' : 'Opcional'}</span>
        </button>
    );
}

export function MetaLeadFormBuilderModal({
    open,
    companyId,
    adAccountId,
    pageId,
    pageName,
    hasLeadsPermission,
    onClose,
    onCreated,
    onRequirePermission,
    onRequireTos,
}: MetaLeadFormBuilderModalProps) {
    const cleanPageName = (pageName && pageName !== 'Tu Página' ? pageName : 'Arias Group').trim();

    const [activePreset, setActivePreset] = useState<PresetId | 'custom'>('erp_google_sheet');
    const [formName, setFormName] = useState(`${cleanPageName} — Directo CRM`);
    const [headline, setHeadline] = useState('Confirma tus datos reales para contactarte por WhatsApp');
    const [standardEnabled, setStandardEnabled] = useState<Record<StandardMetaKey, boolean>>(
        PRESETS.erp_google_sheet.standard,
    );
    const [standardRequired, setStandardRequired] = useState<Record<StandardMetaKey, boolean>>(
        DEFAULT_STANDARD_REQUIRED,
    );
    const [customEnabled, setCustomEnabled] = useState<Record<CustomCrmKey, boolean>>(
        PRESETS.erp_google_sheet.custom,
    );
    const [customRequired, setCustomRequired] = useState<Record<CustomCrmKey, boolean>>(
        DEFAULT_CUSTOM_REQUIRED,
    );
    const [customLabels, setCustomLabels] = useState<Record<CustomCrmKey, string>>(() => ({
        rubro_industria: CUSTOM_CRM_FIELDS[0].defaultLabel,
        facturas_anuales: CUSTOM_CRM_FIELDS[1].defaultLabel,
        metodo_actual: CUSTOM_CRM_FIELDS[2].defaultLabel,
        punto_de_mejora: CUSTOM_CRM_FIELDS[3].defaultLabel,
        urgencia_de_proyecto: CUSTOM_CRM_FIELDS[4].defaultLabel,
        proyectos_disponibles: CUSTOM_CRM_FIELDS[5].defaultLabel,
        comentarios: CUSTOM_CRM_FIELDS[6].defaultLabel,
    }));
    const [customOptionsText, setCustomOptionsText] = useState<Record<CustomCrmKey, string>>(() => ({
        rubro_industria: CUSTOM_CRM_FIELDS[0].defaultOptions,
        facturas_anuales: CUSTOM_CRM_FIELDS[1].defaultOptions,
        metodo_actual: CUSTOM_CRM_FIELDS[2].defaultOptions,
        punto_de_mejora: CUSTOM_CRM_FIELDS[3].defaultOptions,
        urgencia_de_proyecto: CUSTOM_CRM_FIELDS[4].defaultOptions,
        proyectos_disponibles: CUSTOM_CRM_FIELDS[5].defaultOptions,
        comentarios: '',
    }));
    const [creating, setCreating] = useState(false);

    useEffect(() => {
        if (!open) return;
        setFormName(`${cleanPageName} — Directo CRM`);
    }, [open, cleanPageName]);

    if (!open) return null;

    const applyPreset = (id: PresetId) => {
        setActivePreset(id);
        setStandardEnabled({ ...PRESETS[id].standard });
        setStandardRequired({ ...DEFAULT_STANDARD_REQUIRED });
        setCustomEnabled({ ...PRESETS[id].custom });
        setCustomRequired({ ...DEFAULT_CUSTOM_REQUIRED });
        setCustomLabels((prev) => {
            if (id === 'siple_lotificacion' && prev.urgencia_de_proyecto === ERP_URGENCY_LABEL) {
                return { ...prev, urgencia_de_proyecto: SIPLE_URGENCY_LABEL };
            }
            if (id !== 'siple_lotificacion' && prev.urgencia_de_proyecto === SIPLE_URGENCY_LABEL) {
                return { ...prev, urgencia_de_proyecto: ERP_URGENCY_LABEL };
            }
            return prev;
        });
    };

    const enabledStandardList = STANDARD_FIELDS.filter((f) => standardEnabled[f.meta_type]);
    const enabledCustomList = CUSTOM_CRM_FIELDS.filter((f) => customEnabled[f.key]);
    const totalFieldsCount = enabledStandardList.length + enabledCustomList.length;
    const mandatoryFieldsCount =
        enabledStandardList.filter((f) => standardRequired[f.meta_type]).length +
        enabledCustomList.filter((f) => customRequired[f.key]).length;

    const recommendationNote =
        totalFieldsCount <= 3
            ? {
                  tone: 'amber' as const,
                  title: `Formulario rápido (${totalFieldsCount} campos):`,
                  text: 'Maximiza cantidad de leads y baja el costo por clic, pero puede traer más curiosos. Ideal si el Calificador IA filtra rápido por WhatsApp.',
              }
            : totalFieldsCount <= 6
            ? {
                  tone: 'emerald' as const,
                  title: `Balance ágil B2B (${totalFieldsCount} campos):`,
                  text: 'Meta pre-llena los datos de contacto en 1 toque y solo 1–2 clics extra califican dolor y urgencia antes de entrar a /leads.',
              }
            : {
                  tone: 'emerald' as const,
                  title: `Perfilamiento completo estilo Google Sheet (${totalFieldsCount} campos):`,
                  text: 'Captura Industria, Volumen de facturas, Gestión actual, Dolor y Urgencia igual que tu hoja actual para el Calificador IA y /leads.',
              };

    const pageInitials =
        cleanPageName
            .split(/\s+/)
            .filter(Boolean)
            .slice(0, 2)
            .map((w) => w[0]?.toUpperCase() || '')
            .join('') || 'AR';

    const handleCreate = async () => {
        if (!pageId) {
            toast.error('Selecciona primero la página que anuncia.');
            return;
        }
        if (!formName.trim()) {
            toast.error('Escribe un nombre para identificar tu formulario.');
            return;
        }
        if (!standardEnabled.PHONE && !standardEnabled.EMAIL) {
            toast.error('Activa al menos WhatsApp/Teléfono o Correo electrónico para poder contactar al lead.');
            return;
        }

        const fields: MetaLeadFormFieldInput[] = [];
        for (const sf of enabledStandardList) {
            fields.push({
                kind: 'standard',
                meta_type: sf.meta_type,
                required: Boolean(standardRequired[sf.meta_type]),
            });
        }
        for (const cf of enabledCustomList) {
            const label = customLabels[cf.key]?.trim() || cf.defaultLabel;
            const parsedOpts = cf.isOpenText ? [] : parseLineOptions(customOptionsText[cf.key] || '');
            fields.push({
                kind: 'custom',
                key: cf.key,
                label,
                required: Boolean(customRequired[cf.key]),
                ...(parsedOpts.length >= 2 ? { options: parsedOpts } : {}),
            });
        }

        setCreating(true);
        try {
            const res = await metaAdsService.createLeadForm(companyId, {
                ad_account_id: adAccountId,
                page_id: pageId,
                page_name: cleanPageName,
                form_name: formName.trim(),
                headline: headline.trim(),
                fields,
                strict_fields: true,
            });
            toast.success(`Formulario "${res.form.name}" creado en Meta y listo`);
            onCreated(res.form);
            onClose();
        } catch (err: any) {
            if (err?.needs_leads_permission) {
                onRequirePermission?.();
            }
            if (err?.needs_leadgen_tos) {
                onRequireTos?.();
            }
            toast.error(err?.message || 'No se pudo crear el formulario en Meta');
        } finally {
            setCreating(false);
        }
    };

    return (
        <div
            className="fixed inset-0 z-[60] bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-2 sm:p-4"
            onClick={onClose}
        >
            <div
                className="bg-white border border-slate-200 rounded-2xl shadow-2xl w-full max-w-4xl max-h-[92vh] flex flex-col overflow-hidden"
                onClick={(e) => e.stopPropagation()}
            >
                {/* Header */}
                <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between gap-3 bg-white">
                    <div>
                        <div className="flex items-center gap-1.5">
                            <h3 className="text-base font-black text-slate-900">
                                Diseñar Formulario Directo CRM
                            </h3>
                            <InfoHint
                                align="left"
                                text="Elige con un switch qué campos de tu CRM pedir en Meta. Cada lead entrará directo a /leads con estos campos completos y activará el Calificador IA sin pasar por Google Sheets."
                            />
                        </div>
                        <p className="text-[11px] text-slate-500 mt-0.5">
                            Página <strong className="text-slate-700">{cleanPageName}</strong> · Sincronización directa a Leads y Calificador IA
                        </p>
                    </div>
                    <button
                        type="button"
                        onClick={onClose}
                        className="w-8 h-8 rounded-full bg-slate-100 hover:bg-slate-200 text-slate-600 flex items-center justify-center cursor-pointer"
                    >
                        <X className="w-4 h-4" />
                    </button>
                </div>

                {/* Preset Bar */}
                <div className="px-6 py-2.5 bg-white border-b border-slate-100 flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div className="flex items-center gap-1.5">
                        <Sparkles className="w-3.5 h-3.5 text-[#1D4ED8]" />
                        <span className="font-semibold text-slate-700">Plantillas recomendadas:</span>
                        <InfoHint
                            align="left"
                            text="Carga en 1 clic la combinación de campos recomendada según tu objetivo: más volumen o clientes más calificados."
                        />
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                        {(Object.keys(PRESETS) as PresetId[]).map((pid) => {
                            const p = PRESETS[pid];
                            const isSelected = activePreset === pid;
                            return (
                                <button
                                    key={pid}
                                    type="button"
                                    title={p.description}
                                    onClick={() => applyPreset(pid)}
                                    className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-xl border text-[11px] font-semibold transition cursor-pointer ${
                                        isSelected
                                            ? 'border-[#1D4ED8] bg-[#EFF6FF] text-[#1D4ED8]'
                                            : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                                    }`}
                                >
                                    <span>{p.label}</span>
                                    {p.badge && (
                                        <span className="px-1.5 py-0.2 rounded bg-emerald-100 text-emerald-700 text-[9.5px] font-bold">
                                            {p.badge}
                                        </span>
                                    )}
                                </button>
                            );
                        })}
                    </div>
                </div>

                {/* Body */}
                <div className="flex-1 overflow-y-auto bg-[#F8FAFC] px-6 py-5 text-xs">
                    <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
                        {/* Left Column: Config & Switches */}
                        <div className="lg:col-span-7 space-y-4">
                            {!hasLeadsPermission && (
                                <div className="rounded-2xl border border-amber-200 bg-white p-3.5 flex flex-wrap items-center justify-between gap-3">
                                    <div className="flex items-start gap-2.5 min-w-0 flex-1">
                                        <AlertTriangle className="w-4 h-4 text-amber-500 shrink-0 mt-0.5" />
                                        <div className="text-[11px] text-slate-700 leading-relaxed">
                                            <strong className="text-slate-900">Falta autorizar formularios en Meta:</strong>{' '}
                                            para crear el formulario desde aquí sin error, autoriza los permisos con Facebook en 1 clic.
                                        </div>
                                    </div>
                                    <button
                                        type="button"
                                        onClick={() => initiateMetaAdsOAuth(companyId)}
                                        className="px-3 py-1.5 rounded-xl bg-[#0081FB] hover:bg-[#006FE0] text-white text-[11px] font-semibold cursor-pointer shrink-0"
                                    >
                                        Autorizar con Facebook
                                    </button>
                                </div>
                            )}

                            {/* Identity card */}
                            <div className="rounded-2xl bg-white border border-slate-200/90 p-4 space-y-3">
                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                    <div>
                                        <div className="flex items-center gap-1 mb-1">
                                            <label className="font-semibold text-slate-700">Nombre del formulario</label>
                                            <InfoHint
                                                align="left"
                                                text="Nombre interno para reconocer este formulario en Meta Ads Manager y en tu CRM."
                                            />
                                        </div>
                                        <input
                                            type="text"
                                            value={formName}
                                            onChange={(e) => setFormName(e.target.value)}
                                            className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white font-semibold text-slate-800"
                                        />
                                    </div>
                                    <div>
                                        <div className="flex items-center gap-1 mb-1">
                                            <label className="font-semibold text-slate-700">Título al cliente</label>
                                            <InfoHint
                                                align="right"
                                                text="Frase breve que lee el cliente arriba del formulario cuando toca tu anuncio en Facebook o Instagram."
                                            />
                                        </div>
                                        <input
                                            type="text"
                                            value={headline}
                                            onChange={(e) => setHeadline(e.target.value)}
                                            className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-slate-800"
                                        />
                                    </div>
                                </div>
                            </div>

                            {/* Card A: Meta Standard Fields */}
                            <div className="rounded-2xl bg-white border border-slate-200/90 p-4 space-y-2.5">
                                <div className="flex items-center justify-between gap-2 pb-1 border-b border-slate-100">
                                    <div className="flex items-center gap-1.5">
                                        <span className="font-bold text-slate-900">1. Datos de contacto (Estándar Meta)</span>
                                        <InfoHint
                                            align="left"
                                            text="Meta auto-completa estos campos con la información real del perfil del usuario para que envíe sus datos en 2 segundos."
                                        />
                                    </div>
                                    <span className="text-[10.5px] font-semibold text-slate-400">
                                        Auto-llenado en celular
                                    </span>
                                </div>

                                <div className="divide-y divide-slate-100">
                                    {STANDARD_FIELDS.map((field) => {
                                        const isOn = Boolean(standardEnabled[field.meta_type]);
                                        const isReq = isOn && Boolean(standardRequired[field.meta_type]);
                                        return (
                                            <div
                                                key={field.meta_type}
                                                className="py-2.5 flex items-center justify-between gap-3"
                                            >
                                                <div className="min-w-0 flex-1">
                                                    <div className="flex flex-wrap items-center gap-1.5">
                                                        <span className="font-semibold text-slate-800">
                                                            {field.label}
                                                        </span>
                                                        <span className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 text-[10px] font-medium">
                                                            CRM → {field.crmTarget}
                                                        </span>
                                                        <RequiredBadgeButton
                                                            required={isReq}
                                                            onToggle={() => {
                                                                setActivePreset('custom');
                                                                if (!isOn) {
                                                                    setStandardEnabled((prev) => ({
                                                                        ...prev,
                                                                        [field.meta_type]: true,
                                                                    }));
                                                                    setStandardRequired((prev) => ({
                                                                        ...prev,
                                                                        [field.meta_type]: true,
                                                                    }));
                                                                    return;
                                                                }
                                                                setStandardRequired((prev) => ({
                                                                    ...prev,
                                                                    [field.meta_type]: !prev[field.meta_type],
                                                                }));
                                                            }}
                                                        />
                                                        <InfoHint align="left" text={field.hint} />
                                                    </div>
                                                </div>
                                                <ToggleSwitch
                                                    checked={isOn}
                                                    disabled={isReq}
                                                    title={
                                                        isReq
                                                            ? 'Haz clic en "Obligatorio" para cambiarlo a Opcional y poder desactivarlo'
                                                            : undefined
                                                    }
                                                    label={field.label}
                                                    onChange={(next) => {
                                                        setActivePreset('custom');
                                                        setStandardEnabled((prev) => ({
                                                            ...prev,
                                                            [field.meta_type]: next,
                                                        }));
                                                        if (!next) {
                                                            setStandardRequired((prev) => ({
                                                                ...prev,
                                                                [field.meta_type]: false,
                                                            }));
                                                        }
                                                    }}
                                                />
                                            </div>
                                        );
                                    })}
                                </div>
                            </div>

                            {/* Card B: CRM Qualification Fields */}
                            <div className="rounded-2xl bg-white border border-slate-200/90 p-4 space-y-2.5">
                                <div className="flex items-center justify-between gap-2 pb-1 border-b border-slate-100">
                                    <div className="flex items-center gap-1.5">
                                        <span className="font-bold text-slate-900">2. Calificación inteligente de tu CRM</span>
                                        <InfoHint
                                            align="left"
                                            text="Estos campos llenan automáticamente el perfil de cada lead en /leads y entrenan al Calificador IA de WhatsApp antes del primer mensaje."
                                        />
                                    </div>
                                    <span className="text-[10.5px] font-semibold text-[#1D4ED8]">
                                        Conectado al Calificador IA
                                    </span>
                                </div>

                                <div className="divide-y divide-slate-100">
                                    {CUSTOM_CRM_FIELDS.map((field) => {
                                        const isOn = Boolean(customEnabled[field.key]);
                                        const isReq = isOn && Boolean(customRequired[field.key]);
                                        return (
                                            <div key={field.key} className="py-2.5 space-y-2">
                                                <div className="flex items-center justify-between gap-3">
                                                    <div className="min-w-0 flex-1 flex flex-wrap items-center gap-1.5">
                                                        <span className="font-semibold text-slate-800">
                                                            {field.shortName}
                                                        </span>
                                                        <span className="px-1.5 py-0.5 rounded bg-[#EFF6FF] text-[#1D4ED8] text-[10px] font-semibold">
                                                            CRM → {field.crmTarget}
                                                        </span>
                                                        {isOn && (
                                                            <RequiredBadgeButton
                                                                required={isReq}
                                                                onToggle={() => {
                                                                    setActivePreset('custom');
                                                                    setCustomRequired((prev) => ({
                                                                        ...prev,
                                                                        [field.key]: !prev[field.key],
                                                                    }));
                                                                }}
                                                            />
                                                        )}
                                                        <InfoHint align="left" text={field.hint} />
                                                    </div>
                                                    <ToggleSwitch
                                                        checked={isOn}
                                                        disabled={isReq}
                                                        title={
                                                            isReq
                                                                ? 'Haz clic en "Obligatorio" para cambiarlo a Opcional y poder desactivarlo'
                                                                : undefined
                                                        }
                                                        label={field.shortName}
                                                        onChange={(next) => {
                                                            setActivePreset('custom');
                                                            setCustomEnabled((prev) => ({
                                                                ...prev,
                                                                [field.key]: next,
                                                            }));
                                                            if (!next) {
                                                                setCustomRequired((prev) => ({
                                                                    ...prev,
                                                                    [field.key]: false,
                                                                }));
                                                            }
                                                        }}
                                                    />
                                                </div>

                                                {isOn && (
                                                    <div className="pl-2 space-y-1.5 border-l-2 border-blue-100">
                                                        <input
                                                            type="text"
                                                            value={customLabels[field.key]}
                                                            onChange={(e) =>
                                                                setCustomLabels((prev) => ({
                                                                    ...prev,
                                                                    [field.key]: e.target.value,
                                                                }))
                                                            }
                                                            className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 bg-slate-50/60 text-[11px] text-slate-800"
                                                            placeholder="Pregunta para el cliente..."
                                                        />
                                                        {!field.isOpenText && (
                                                            <div className="space-y-1">
                                                                <div className="flex items-start gap-1.5">
                                                                    <textarea
                                                                        rows={3}
                                                                        value={customOptionsText[field.key]}
                                                                        onChange={(e) =>
                                                                            setCustomOptionsText((prev) => ({
                                                                                ...prev,
                                                                                [field.key]: e.target.value,
                                                                            }))
                                                                        }
                                                                        className="flex-1 px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-[10.5px] text-slate-600 leading-relaxed resize-y"
                                                                        placeholder="1 opción por línea..."
                                                                    />
                                                                    <InfoHint
                                                                        align="right"
                                                                        text="Escribe 1 opción por línea. Puedes usar comas dentro de una opción (ej. De 500 a 2,000 o Excel, papel, etc.) sin que se parta."
                                                                    />
                                                                </div>
                                                                <p className="text-[10px] text-slate-400">
                                                                    1 opción por línea ({parseLineOptions(customOptionsText[field.key] || '').length} opciones)
                                                                </p>
                                                            </div>
                                                        )}
                                                    </div>
                                                )}
                                            </div>
                                        );
                                    })}
                                </div>
                            </div>

                            {/* Recommendation Banner */}
                            <div
                                className={`rounded-2xl border px-4 py-3 text-[11px] leading-relaxed ${
                                    recommendationNote.tone === 'emerald'
                                        ? 'bg-emerald-50/70 border-emerald-200/80 text-emerald-950'
                                        : recommendationNote.tone === 'amber'
                                        ? 'bg-amber-50/70 border-amber-200/80 text-amber-950'
                                        : 'bg-[#F4F7FC] border-blue-200/80 text-slate-800'
                                }`}
                            >
                                <strong>{recommendationNote.title}</strong> {recommendationNote.text}
                            </div>
                        </div>

                        {/* Right Column: Live Mobile Preview */}
                        <div className="lg:col-span-5 lg:sticky lg:top-0">
                            <div className="rounded-2xl bg-white border border-slate-200/90 overflow-hidden shadow-xs">
                                <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-100 flex items-center justify-between gap-2">
                                    <span className="inline-flex items-center gap-1.5 text-[11px] font-bold text-slate-700">
                                        <Smartphone className="w-3.5 h-3.5 text-[#1D4ED8]" />
                                        Vista previa en celular
                                    </span>
                                    <span className="text-[10px] font-semibold text-slate-400">
                                        {totalFieldsCount} campos · {mandatoryFieldsCount} obligatorios
                                    </span>
                                </div>

                                <div className="p-4 space-y-3 bg-white">
                                    <div className="flex items-center gap-2.5">
                                        <div className="w-8 h-8 rounded-full bg-[#1877F2] text-white text-[11px] font-bold flex items-center justify-center shrink-0">
                                            {pageInitials}
                                        </div>
                                        <div className="min-w-0">
                                            <p className="text-xs font-bold text-slate-900 truncate">{cleanPageName}</p>
                                            <p className="text-[10px] text-slate-400">Formulario Instantáneo Meta</p>
                                        </div>
                                    </div>

                                    <p className="text-[11.5px] font-semibold text-slate-800 leading-snug">
                                        {headline || 'Confirma tus datos reales para contactarte por WhatsApp'}
                                    </p>

                                    <div className="space-y-2 pt-1">
                                        {enabledStandardList.map((sf) => {
                                            const isReq = Boolean(standardRequired[sf.meta_type]);
                                            return (
                                                <div
                                                    key={sf.meta_type}
                                                    className="rounded-xl border border-slate-200 bg-slate-50/70 px-3 py-2"
                                                >
                                                    <div className="flex items-center justify-between text-[10px] text-slate-500">
                                                        <span>
                                                            {sf.label}{' '}
                                                            {isReq ? (
                                                                <span className="text-rose-500 font-bold">*</span>
                                                            ) : (
                                                                <span className="text-slate-400">(Opcional)</span>
                                                            )}
                                                        </span>
                                                        <span className="text-slate-400">Auto-llenado</span>
                                                    </div>
                                                    <p className="text-[11px] font-medium text-slate-400 mt-0.5">
                                                        {sf.previewPlaceholder}
                                                    </p>
                                                </div>
                                            );
                                        })}

                                        {enabledCustomList.map((cf) => {
                                            const isReq = Boolean(customRequired[cf.key]);
                                            const baseOpts = cf.isOpenText
                                                ? []
                                                : parseLineOptions(customOptionsText[cf.key] || '').slice(0, 6);
                                            const opts =
                                                !isReq &&
                                                baseOpts.length >= 2 &&
                                                !baseOpts.some((o) => /no\s+aplica|prefiero\s+no|omitir|n\/a/i.test(o))
                                                    ? [...baseOpts.slice(0, 5), 'Prefiero no responder']
                                                    : baseOpts;
                                            return (
                                                <div
                                                    key={cf.key}
                                                    className="rounded-xl border border-blue-100 bg-[#F8FAFC] px-3 py-2 space-y-1.5"
                                                >
                                                    <p className="text-[10.5px] font-semibold text-slate-800 leading-snug">
                                                        {customLabels[cf.key] || cf.defaultLabel}{' '}
                                                        {isReq ? (
                                                            <span className="text-rose-500 font-bold">*</span>
                                                        ) : (
                                                            <span className="text-slate-400 font-normal">(Opcional)</span>
                                                        )}
                                                    </p>
                                                    {opts.length >= 2 ? (
                                                        <div className="flex flex-wrap gap-1">
                                                            {opts.map((opt, idx) => (
                                                                <span
                                                                    key={idx}
                                                                    className="px-2 py-0.5 rounded-lg border border-slate-200 bg-white text-[9.5px] font-medium text-slate-600"
                                                                >
                                                                    {opt}
                                                                </span>
                                                            ))}
                                                        </div>
                                                    ) : (
                                                        <div className="rounded-lg border border-slate-200 bg-white px-2 py-1 text-[10px] text-slate-400">
                                                            Respuesta escrita del cliente...
                                                        </div>
                                                    )}
                                                </div>
                                            );
                                        })}
                                    </div>

                                    <div className="pt-1 space-y-2">
                                        <div className="w-full py-2 rounded-xl bg-[#1877F2] text-white text-center text-[11.5px] font-bold opacity-95">
                                            Enviar solicitud
                                        </div>
                                        <div className="flex items-center justify-center gap-1.5 text-[10.5px] font-semibold text-emerald-700">
                                            <CheckCircle2 className="w-3.5 h-3.5" />
                                            <span>Entrada directa a /leads + Calificador IA</span>
                                        </div>
                                    </div>
                                </div>
                            </div>
                        </div>
                    </div>
                </div>

                {/* Footer */}
                <div className="px-6 py-3.5 border-t border-slate-100 bg-white flex flex-wrap items-center justify-between gap-2">
                    <button
                        type="button"
                        onClick={onClose}
                        className="px-4 py-2 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                    >
                        Cancelar
                    </button>

                    <div className="flex items-center gap-2">
                        {!hasLeadsPermission && (
                            <button
                                type="button"
                                onClick={() => initiateMetaAdsOAuth(companyId)}
                                className="px-3.5 py-2 rounded-xl border border-blue-200 bg-[#EFF6FF] hover:bg-blue-100 text-[#1D4ED8] text-xs font-semibold cursor-pointer"
                            >
                                Autorizar con Facebook
                            </button>
                        )}
                        <button
                            type="button"
                            onClick={handleCreate}
                            disabled={creating}
                            className="inline-flex items-center gap-1.5 px-5 py-2 rounded-xl bg-[#1D4ED8] hover:bg-[#1E40AF] text-white text-xs font-semibold disabled:opacity-60 cursor-pointer"
                        >
                            {creating && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                            Crear formulario en Meta
                        </button>
                    </div>
                </div>
            </div>
        </div>
    );
}
