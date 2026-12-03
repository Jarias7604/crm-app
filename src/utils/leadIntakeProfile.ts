export type IntakeFieldCategory =
    | 'priority'
    | 'pain'
    | 'scale'
    | 'role'
    | 'context'
    | 'source'
    | 'meta';

export type IntakeUrgencyLevel = 'high' | 'medium' | 'low';

export interface IntakeFieldDefinition {
    key: string;
    label: string;
    shortLabel: string;
    category: IntakeFieldCategory;
    aliases: string[];
    isExtra?: boolean;
}

export interface LeadIntakeDisplaySettings {
    company_id: string;
    visible_in_detail: string[];
    visible_in_table: string[];
    visible_in_ai: string[];
    custom_field_labels: Record<string, string>;
    show_in_timeline: boolean;
}

export interface LeadIntakeEntry {
    key: string;
    label: string;
    shortLabel: string;
    category: IntakeFieldCategory;
    value: string;
    isExtra?: boolean;
}

export interface LeadIntakeProfile {
    hasData: boolean;
    sourceKind: 'meta_direct' | 'google_sheets' | null;
    sourceFormName: string | null;
    sourceSheetName: string | null;
    sourceRowNumber: number | null;
    syncedAt: string | null;
    urgencyLevel: IntakeUrgencyLevel | null;
    values: Record<string, string>;
    entries: LeadIntakeEntry[];
    reentries: Array<{
        at: string | null;
        sheetName: string | null;
        rowNumber: number | null;
        adName: string | null;
        product: string | null;
        urgency: string | null;
        improvementArea: string | null;
        comments: string | null;
        fields: Record<string, string>;
    }>;
}

export interface LeadIntakeTimelineEvent {
    id: string;
    kind: 'initial' | 'reentry';
    timestamp: string | null;
    sheetName: string | null;
    rowNumber: number | null;
    entries: Array<{ key: string; label: string; value: string }>;
}

export const CANONICAL_INTAKE_FIELDS: IntakeFieldDefinition[] = [
    {
        key: 'urgencia',
        label: 'Urgencia del Proyecto',
        shortLabel: 'Urgencia',
        category: 'priority',
        aliases: ['URGENCIA DE PROJECTO', 'URGENCIA DE PROYECTO', 'URGENCIA', 'PLAZO'],
    },
    {
        key: 'punto_de_mejora',
        label: 'Punto de Mejora (Dolor)',
        shortLabel: 'Punto de Mejora',
        category: 'pain',
        aliases: ['PUNTO DE MEJORA', 'AREA DE MEJORA', 'NECESIDAD'],
    },
    {
        key: 'facturas_anual',
        label: 'Facturas Anuales (Volumen)',
        shortLabel: 'Facturas Anuales',
        category: 'scale',
        aliases: ['FACTURAS ANUAL', 'FACTURAS ANUALES', 'FACTURAS AL ANO'],
    },
    {
        key: 'cargo',
        label: 'Cargo / Rol',
        shortLabel: 'Cargo',
        category: 'role',
        aliases: ['CARGO', 'PUESTO', 'ROL', 'CATEGORIA DE CARGO'],
    },
    {
        key: 'metodo_actual',
        label: 'Método de Gestión Actual',
        shortLabel: 'Gestión Actual',
        category: 'context',
        aliases: ['METODO DE GESTION ACTUAL', 'METODO ACTUAL'],
    },
    {
        key: 'proyectos_disponibles',
        label: 'Proyectos Disponibles (SIPLE)',
        shortLabel: 'Proyectos',
        category: 'scale',
        aliases: ['CANTIDAD DE PROYECTOS DISPONIBLES', 'PROYECTOS DISPONIBLES', 'CANTIDAD DE PROYECTOS'],
    },
    {
        key: 'anuncio',
        label: 'Anuncio / Campaña',
        shortLabel: 'Anuncio',
        category: 'source',
        aliases: ['ANUNCIO DE CONVERSION', 'ANUNCIO', 'CAMPANA', 'CAMPAIGN'],
    },
    {
        key: 'comentarios',
        label: 'Comentarios del Prospecto',
        shortLabel: 'Comentarios',
        category: 'context',
        aliases: ['COMENTARIOS SOBRE PROSPECTO', 'COMENTARIOS', 'OBSERVACIONES', 'NOTAS'],
    },
    {
        key: 'fecha_formulario',
        label: 'Fecha de Formulario',
        shortLabel: 'Fecha Form',
        category: 'meta',
        aliases: ['FECHA DE INGRESO', 'FECHA', 'TIMESTAMP', 'MARCA TEMPORAL'],
    },
];

export const DEFAULT_INTAKE_DISPLAY_SETTINGS: Omit<LeadIntakeDisplaySettings, 'company_id'> = {
    visible_in_detail: [
        'urgencia',
        'punto_de_mejora',
        'facturas_anual',
        'cargo',
        'metodo_actual',
        'proyectos_disponibles',
        'anuncio',
        'comentarios',
    ],
    visible_in_table: ['punto_de_mejora', 'urgencia'],
    visible_in_ai: [
        'urgencia',
        'punto_de_mejora',
        'facturas_anual',
        'cargo',
        'metodo_actual',
        'proyectos_disponibles',
        'anuncio',
        'comentarios',
    ],
    custom_field_labels: {},
    show_in_timeline: true,
};

// Columns already promoted to first-class Lead columns — skip when discovering dynamic extra Excel/Meta columns
const BASE_LEAD_HEADER_ALIASES = new Set([
    'NOMBRE COMPLETO', 'NOMBRE', 'FULL NAME', 'FULL_NAME', 'FIRST_NAME', 'LAST_NAME', 'CONTACTO',
    'CORREO ELECTRONICO', 'CORREO', 'EMAIL', 'E-MAIL', 'MAIL', 'WORK_EMAIL',
    'TELEFONO', 'CELULAR', 'WHATSAPP', 'PHONE', 'PHONE_NUMBER', 'MOVIL',
    'EMPRESA', 'NEGOCIO', 'COMPANY', 'COMPANY_NAME', 'NOMBRE EMPRESA', 'RAZON SOCIAL',
    'INDUSTRIA', 'RUBRO', 'SECTOR', 'GIRO',
    'ESTADO CRM', 'CRM STATUS', 'ID CRM',
]);

export function normalizeIntakeKey(raw: string): string {
    return String(raw || '')
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toUpperCase()
        .replace(/\s+/g, ' ')
        .trim();
}

const ALIAS_TO_CANONICAL = new Map<string, IntakeFieldDefinition>();
for (const def of CANONICAL_INTAKE_FIELDS) {
    for (const alias of def.aliases) {
        ALIAS_TO_CANONICAL.set(normalizeIntakeKey(alias), def);
    }
}

function toTitleLabel(rawHeader: string): string {
    const cleaned = String(rawHeader || '').replace(/\s+/g, ' ').trim();
    if (!cleaned) return 'Campo Extra';
    if (cleaned === cleaned.toUpperCase()) {
        return cleaned
            .toLowerCase()
            .replace(/(^|\s)\S/g, (ch) => ch.toUpperCase());
    }
    return cleaned;
}

function makeExtraKey(rawHeader: string): string {
    const slug = normalizeIntakeKey(rawHeader)
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '_')
        .replace(/^_+|_+$/g, '');
    return `extra:${slug || 'campo'}`;
}

export function inferUrgencyLevel(urgency?: string | null): IntakeUrgencyLevel | null {
    const text = String(urgency || '').trim();
    if (!text) return null;
    if (/lo\s+antes\s+posible|inmediat|urgente|hoy|esta\s+semana|\basap\b/i.test(text)) {
        return 'high';
    }
    if (/solo\s+(?:estoy\s+)?buscando|solo\s+informaci|evaluando|sin\s+prisa/i.test(text)) {
        return 'low';
    }
    return 'medium';
}

const NOTE_PREFIX_TO_CANONICAL: Array<{ prefix: RegExp; key: string }> = [
    { prefix: /^cargo$/i, key: 'cargo' },
    { prefix: /^punto de mejora$/i, key: 'punto_de_mejora' },
    { prefix: /^facturas anuales$/i, key: 'facturas_anual' },
    { prefix: /^gesti[oó]n actual$/i, key: 'metodo_actual' },
    { prefix: /^urgencia$/i, key: 'urgencia' },
    { prefix: /^proyectos disponibles$/i, key: 'proyectos_disponibles' },
    { prefix: /^anuncio$/i, key: 'anuncio' },
    { prefix: /^fecha formulario$/i, key: 'fecha_formulario' },
    { prefix: /^comentarios$/i, key: 'comentarios' },
];

function parseIntakeFromNotes(notes?: string | null): {
    sheetName: string | null;
    rowNumber: number | null;
    values: Record<string, string>;
} {
    const result: { sheetName: string | null; rowNumber: number | null; values: Record<string, string> } = {
        sheetName: null,
        rowNumber: null,
        values: {},
    };
    const text = String(notes || '').trim();
    if (!text) return result;

    const headerMatch = text.match(
        /Google Sheets\s*\(([^()·\n]+?)\s*·\s*Fila\s*(\d+)\)/i,
    );
    if (headerMatch) {
        result.sheetName = headerMatch[1].trim();
        result.rowNumber = Number(headerMatch[2]) || null;
    }

    for (const rawLine of text.split(/\r?\n/)) {
        const line = rawLine.trim();
        if (!line.startsWith('•')) continue;
        const colonIdx = line.indexOf(':');
        if (colonIdx <= 1) continue;
        const rawLabel = line.slice(1, colonIdx).trim();
        const val = line.slice(colonIdx + 1).trim();
        if (!val) continue;

        for (const mapping of NOTE_PREFIX_TO_CANONICAL) {
            if (mapping.prefix.test(rawLabel) && !result.values[mapping.key]) {
                result.values[mapping.key] =
                    mapping.key === 'fecha_formulario'
                        ? formatLeadIntakeFormDate(val)
                        : resolveLeadIntakeOptionValue(val);
                break;
            }
        }
    }

    return result;
}

const CANONICAL_BY_KEY = new Map<string, IntakeFieldDefinition>(
    CANONICAL_INTAKE_FIELDS.map((f) => [f.key, f]),
);

const DEFAULT_META_OPTION_LABELS: Record<string, string> = {
    rubro_industria_opt_1: 'Comercio y tiendas',
    rubro_industria_opt_2: 'Distribución y ventas al por mayor',
    rubro_industria_opt_3: 'Restaurantes y alimentos',
    rubro_industria_opt_4: 'Servicios profesionales',
    rubro_industria_opt_5: 'Manufactura e industria',
    rubro_industria_opt_6: 'Otro',
    rubro_industria_opt_7: 'Prefiero no responder',
    facturas_anuales_opt_1: 'Menos de 500',
    facturas_anuales_opt_2: 'De 500 a 2,000',
    facturas_anuales_opt_3: 'De 2,001 a 5,000',
    facturas_anuales_opt_4: 'De 5,001 a 10,000',
    facturas_anuales_opt_5: 'Más de 10,000',
    facturas_anuales_opt_6: 'No conozco el dato exacto',
    facturas_anuales_opt_7: 'Prefiero no responder',
    metodo_actual_opt_1: 'Manualmente (Excel, papel, etc.)',
    metodo_actual_opt_2: 'Con un sistema propio',
    metodo_actual_opt_3: 'Con un sistema contratado o arrendado',
    metodo_actual_opt_4: 'Combinamos procesos manuales y digitales',
    metodo_actual_opt_5: 'Prefiero no responder',
    punto_de_mejora_opt_1: 'Facturación electrónica',
    punto_de_mejora_opt_2: 'Inventarios y productos',
    punto_de_mejora_opt_3: 'Ventas y compras',
    punto_de_mejora_opt_4: 'Contabilidad y finanzas',
    punto_de_mejora_opt_5: 'Control integral del negocio',
    punto_de_mejora_opt_6: 'Prefiero no responder',
    urgencia_de_proyecto_opt_1: 'Lo antes posible',
    urgencia_de_proyecto_opt_2: 'En los próximos 1 a 3 meses',
    urgencia_de_proyecto_opt_3: 'En los próximos 3 a 6 meses',
    urgencia_de_proyecto_opt_4: 'Por ahora solo estoy buscando información',
    urgencia_de_proyecto_opt_5: 'Prefiero no responder',
    proyectos_disponibles_opt_1: '1 a 3 proyectos',
    proyectos_disponibles_opt_2: '4 a 6 proyectos',
    proyectos_disponibles_opt_3: '7 a 9 proyectos',
    proyectos_disponibles_opt_4: '10 a 15 proyectos',
    proyectos_disponibles_opt_5: 'Más de 15 proyectos',
    proyectos_disponibles_opt_6: 'Prefiero no responder',
};

export function resolveLeadIntakeOptionValue(rawValue: string): string {
    const clean = String(rawValue ?? '').trim();
    if (!clean || !/\b[a-z0-9_]+_opt_\d+\b/i.test(clean)) return clean;
    return clean.replace(/\b[a-z0-9_]+_opt_\d+\b/gi, (m) => DEFAULT_META_OPTION_LABELS[m.toLowerCase()] || m);
}

export function formatLeadIntakeFormDate(rawValue: string, timeZone = 'America/El_Salvador'): string {
    const clean = String(rawValue ?? '').trim();
    if (!clean) return '';
    // Format ISO timestamps like "2026-12-02T22:35:02+0000" into clean readable local date & time
    if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(clean)) {
        const normalizedIso = clean.replace(/([+-]\d{2})(\d{2})$/, '$1:$2');
        const parsed = new Date(normalizedIso);
        if (!Number.isNaN(parsed.getTime())) {
            try {
                return new Intl.DateTimeFormat('es-SV', {
                    timeZone,
                    day: '2-digit',
                    month: 'short',
                    year: 'numeric',
                    hour: '2-digit',
                    minute: '2-digit',
                    hour12: true,
                }).format(parsed);
            } catch {
                // fallback below
            }
        }
    }
    return clean;
}

function mapRawFieldsToEntries(
    rawFields: Record<string, unknown> | null | undefined,
    customLabels?: Record<string, string>,
): { values: Record<string, string>; entries: LeadIntakeEntry[] } {
    const values: Record<string, string> = {};
    const entriesByKey = new Map<string, LeadIntakeEntry>();

    if (rawFields && typeof rawFields === 'object') {
        for (const [rawKey, rawVal] of Object.entries(rawFields)) {
            const rawTrimmed = String(rawVal ?? '').trim();
            if (!rawTrimmed) continue;
            const norm = normalizeIntakeKey(rawKey);
            if (!norm || BASE_LEAD_HEADER_ALIASES.has(norm)) continue;

            const canonical = ALIAS_TO_CANONICAL.get(norm);
            const val = canonical?.key === 'fecha_formulario'
                ? formatLeadIntakeFormDate(rawTrimmed)
                : resolveLeadIntakeOptionValue(rawTrimmed);
            if (canonical) {
                if (!values[canonical.key]) {
                    values[canonical.key] = val;
                    const label = customLabels?.[canonical.key] || canonical.label;
                    entriesByKey.set(canonical.key, {
                        key: canonical.key,
                        label,
                        shortLabel: customLabels?.[canonical.key] || canonical.shortLabel,
                        category: canonical.category,
                        value: val,
                    });
                }
            } else {
                const extraKey = makeExtraKey(rawKey);
                if (!values[extraKey]) {
                    values[extraKey] = val;
                    const label = customLabels?.[extraKey] || toTitleLabel(rawKey);
                    entriesByKey.set(extraKey, {
                        key: extraKey,
                        label,
                        shortLabel: label,
                        category: 'context',
                        value: val,
                        isExtra: true,
                    });
                }
            }
        }
    }

    // Order canonical fields consistently, then append dynamic extra fields
    const ordered: LeadIntakeEntry[] = [];
    for (const def of CANONICAL_INTAKE_FIELDS) {
        const entry = entriesByKey.get(def.key);
        if (entry) ordered.push(entry);
    }
    for (const entry of entriesByKey.values()) {
        if (entry.isExtra) ordered.push(entry);
    }

    return { values, entries: ordered };
}

export interface LeadLikeInput {
    id?: string;
    meta_campaign_name?: string | null;
    next_action_notes?: string | null;
    raw_meta_payload?: Record<string, any> | null;
    created_at?: string | null;
}

export function extractLeadIntakeProfile(
    lead: LeadLikeInput | null | undefined,
    customLabels?: Record<string, string>,
): LeadIntakeProfile {
    if (!lead) {
        return {
            hasData: false,
            sourceKind: null,
            sourceFormName: null,
            sourceSheetName: null,
            sourceRowNumber: null,
            syncedAt: null,
            urgencyLevel: null,
            values: {},
            entries: [],
            reentries: [],
        };
    }

    const meta = lead.raw_meta_payload && typeof lead.raw_meta_payload === 'object'
        ? lead.raw_meta_payload
        : null;

    const rawFields = meta?.fields && typeof meta.fields === 'object' ? meta.fields : null;
    const mapped = mapRawFieldsToEntries(rawFields, customLabels);

    const parsedNotes = parseIntakeFromNotes(lead.next_action_notes);
    const values: Record<string, string> = { ...mapped.values };
    const entriesByKey = new Map<string, LeadIntakeEntry>(mapped.entries.map((e) => [e.key, e]));

    // Backfill any missing canonical fields from historical structured notes or meta_campaign_name
    for (const [k, v] of Object.entries(parsedNotes.values)) {
        if (!values[k] && v) {
            values[k] = v;
            const def = CANONICAL_BY_KEY.get(k);
            if (def) {
                entriesByKey.set(k, {
                    key: def.key,
                    label: customLabels?.[def.key] || def.label,
                    shortLabel: customLabels?.[def.key] || def.shortLabel,
                    category: def.category,
                    value: v,
                });
            }
        }
    }

    if (!values.anuncio && lead.meta_campaign_name && String(lead.meta_campaign_name).trim()) {
        const ad = String(lead.meta_campaign_name).trim();
        values.anuncio = ad;
        const def = CANONICAL_BY_KEY.get('anuncio')!;
        entriesByKey.set('anuncio', {
            key: def.key,
            label: customLabels?.anuncio || def.label,
            shortLabel: customLabels?.anuncio || def.shortLabel,
            category: def.category,
            value: ad,
        });
    }

    const orderedEntries: LeadIntakeEntry[] = [];
    for (const def of CANONICAL_INTAKE_FIELDS) {
        const entry = entriesByKey.get(def.key);
        if (entry) orderedEntries.push(entry);
    }
    for (const entry of entriesByKey.values()) {
        if (entry.isExtra) orderedEntries.push(entry);
    }

    const reentries = Array.isArray(meta?.reentries)
        ? meta.reentries.map((r: any) => ({
            at: r?.at ? String(r.at) : null,
            sheetName: r?.sheet_name ? String(r.sheet_name) : null,
            rowNumber: r?.row_number ? Number(r.row_number) : null,
            adName: r?.ad_name ? String(r.ad_name) : null,
            product: r?.product ? String(r.product) : null,
            urgency: r?.urgency ? resolveLeadIntakeOptionValue(String(r.urgency)) : null,
            improvementArea: r?.improvement_area ? resolveLeadIntakeOptionValue(String(r.improvement_area)) : null,
            comments: r?.comments ? String(r.comments) : null,
            fields: r?.fields && typeof r.fields === 'object' ? r.fields : {},
        }))
        : [];

    const sourceSheetName = (meta?.sheet_name ? String(meta.sheet_name) : null) || parsedNotes.sheetName;
    const sourceRowNumber = (meta?.row_number ? Number(meta.row_number) : null) || parsedNotes.rowNumber;
    const sourceFormName = meta?.form_name ? String(meta.form_name).trim() : null;
    const isMetaDirectNote = /(?:📋\s*)?Entrada directa Meta Ads|\[Reingreso directo Meta/i.test(
        String(lead.next_action_notes || ''),
    );
    const sourceKind: 'meta_direct' | 'google_sheets' | null =
        meta?.source === 'meta_direct' || meta?.intake_mode === 'crm_direct' || isMetaDirectNote
            ? 'meta_direct'
            : meta?.source === 'google_sheets' || Boolean(sourceSheetName) || Boolean(sourceRowNumber)
            ? 'google_sheets'
            : null;

    return {
        hasData: orderedEntries.length > 0 || reentries.length > 0,
        sourceKind,
        sourceFormName,
        sourceSheetName,
        sourceRowNumber,
        syncedAt: meta?.synced_at ? String(meta.synced_at) : null,
        urgencyLevel: inferUrgencyLevel(values.urgencia),
        values,
        entries: orderedEntries,
        reentries,
    };
}

export function getLeadIntakeFieldValue(
    lead: LeadLikeInput | null | undefined,
    fieldKey: string,
): string {
    const profile = extractLeadIntakeProfile(lead);
    return profile.values[fieldKey] || '';
}

export function discoverAvailableIntakeFields(
    leads: LeadLikeInput[],
    customLabels?: Record<string, string>,
): IntakeFieldDefinition[] {
    const extras = new Map<string, IntakeFieldDefinition>();

    for (const lead of leads || []) {
        const rawFields = lead?.raw_meta_payload?.fields;
        if (!rawFields || typeof rawFields !== 'object') continue;
        for (const [rawKey, rawVal] of Object.entries(rawFields)) {
            if (!String(rawVal ?? '').trim()) continue;
            const norm = normalizeIntakeKey(rawKey);
            if (!norm || BASE_LEAD_HEADER_ALIASES.has(norm) || ALIAS_TO_CANONICAL.has(norm)) continue;
            const extraKey = makeExtraKey(rawKey);
            if (!extras.has(extraKey)) {
                const label = customLabels?.[extraKey] || toTitleLabel(rawKey);
                extras.set(extraKey, {
                    key: extraKey,
                    label,
                    shortLabel: label,
                    category: 'context',
                    aliases: [norm],
                    isExtra: true,
                });
            }
        }
    }

    const baseList = CANONICAL_INTAKE_FIELDS.map((f) =>
        customLabels?.[f.key]
            ? { ...f, label: customLabels[f.key], shortLabel: customLabels[f.key] }
            : f,
    );

    return [...baseList, ...Array.from(extras.values())];
}

export function isAutoSheetIntakeNote(notes?: string | null): boolean {
    const text = String(notes || '').trim();
    if (!text) return false;
    const blocks = text.split(/\n{2,}/).map((b) => b.trim()).filter(Boolean);
    if (blocks.length === 0) return false;
    return blocks.every((block) =>
        /^(?:📋\s*Prospecto ingresado automáticamente desde Google Sheets|♻️\s*Reingreso desde formulario|(?:📋\s*)?Entrada directa Meta Ads|📋\s*Prospecto ingresado directo desde Meta Ads|\[Reingreso directo Meta)/i.test(
            block,
        ),
    );
}

export function buildLeadIntakeTimelineEvents(
    lead: LeadLikeInput | null | undefined,
    customLabels?: Record<string, string>,
): LeadIntakeTimelineEvent[] {
    if (!lead) return [];
    const profile = extractLeadIntakeProfile(lead, customLabels);
    const events: LeadIntakeTimelineEvent[] = [];

    if (profile.entries.length > 0) {
        events.push({
            id: `intake-initial-${lead.id || 'lead'}`,
            kind: 'initial',
            timestamp: profile.syncedAt || lead.created_at || null,
            sheetName: profile.sourceSheetName,
            rowNumber: profile.sourceRowNumber,
            entries: profile.entries.map((e) => ({
                key: e.key,
                label: e.label,
                value: e.value,
            })),
        });
    }

    profile.reentries.forEach((reentry, index) => {
        const mapped = mapRawFieldsToEntries(reentry.fields, customLabels);
        const entries: Array<{ key: string; label: string; value: string }> =
            mapped.entries.length > 0
                ? mapped.entries.map((e) => ({ key: e.key, label: e.label, value: e.value }))
                : ([
                    reentry.product ? { key: 'producto', label: 'Producto de interés', value: reentry.product } : null,
                    reentry.improvementArea
                        ? { key: 'punto_de_mejora', label: 'Punto de Mejora (Dolor)', value: reentry.improvementArea }
                        : null,
                    reentry.urgency ? { key: 'urgencia', label: 'Urgencia del Proyecto', value: reentry.urgency } : null,
                    reentry.adName ? { key: 'anuncio', label: 'Anuncio / Campaña', value: reentry.adName } : null,
                    reentry.comments ? { key: 'comentarios', label: 'Comentarios del Prospecto', value: reentry.comments } : null,
                ].filter(Boolean) as Array<{ key: string; label: string; value: string }>);

        events.push({
            id: `intake-reentry-${lead.id || 'lead'}-${index}`,
            kind: 'reentry',
            timestamp: reentry.at,
            sheetName: reentry.sheetName,
            rowNumber: reentry.rowNumber,
            entries,
        });
    });

    return events;
}
