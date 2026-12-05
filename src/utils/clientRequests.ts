/**
 * Shared Domain Engine — External Client Requests Portal (SaaS Multi-Tenant)
 *
 * Core product rules:
 * 1. Flexible status flow:
 *    - Fast path (common bug / standard request): queued → in_progress → completed
 *    - Optional stages (customizations / complex items): in_review, waiting_client, ready_for_approval
 * 2. Priority Lock (Drag & Drop guardrail):
 *    - Clients can ONLY reorder requests in 'queued' ("En cola").
 *    - Once a request moves to 'in_review', 'in_progress', 'waiting_client',
 *      'ready_for_approval', or 'completed', its priority is LOCKED so planning &
 *      active development hours are never wasted.
 * 3. Client-scoped visibility & email authorization (explicit email OR company domain).
 */

export type ClientRequestType = 'bug' | 'feature';

export type ClientRequestStatus =
    | 'queued'
    | 'in_review'
    | 'in_progress'
    | 'waiting_client'
    | 'ready_for_approval'
    | 'completed';

export type ClientRequestUrgency = 'low' | 'normal' | 'high' | 'critical';

export interface ClientRequestAttachment {
    path: string;
    name: string;
    mime_type: string;
    size: number;
    uploaded_at: string;
    uploaded_by?: string;
    signed_url?: string | null;
}

export interface ClientPortalAccount {
    id: string;
    company_id: string;
    name: string;
    slug: string;
    software_name: string;
    modules: string[];
    allowed_domains: string[];
    logo_url: string | null;
    accent_color: string;
    is_active: boolean;
    last_reordered_by_name?: string | null;
    last_reordered_at?: string | null;
    survey_requested_at?: string | null;
    created_at: string;
    updated_at: string;
}

export interface ClientPortalUser {
    id: string;
    company_id: string;
    portal_account_id: string;
    email: string;
    full_name: string;
    phone: string | null;
    role_label: string | null;
    is_active: boolean;
    last_login_at: string | null;
    created_at: string;
}

export interface ClientRequestItem {
    id: string;
    company_id: string;
    portal_account_id: string;
    requester_user_id: string | null;
    requester_name: string;
    requester_email: string;
    request_code: string;
    request_type: ClientRequestType;
    title: string;
    description: string;
    module_name: string | null;
    status: ClientRequestStatus;
    client_priority_rank: number;
    urgency: ClientRequestUrgency;
    due_date: string | null;
    assigned_to: string | null;
    attachments: ClientRequestAttachment[];
    internal_notes?: string | null;
    approved_by_name?: string | null;
    approved_at?: string | null;
    completed_at?: string | null;
    linked_ticket_id?: string | null;
    upvote_count?: number;
    csat_rating?: number | null;
    csat_tags?: string[];
    csat_comment?: string | null;
    csat_rated_by?: string | null;
    csat_rated_at?: string | null;
    merged_into_request_id?: string | null;
    requested_at: string | null;
    created_at: string;
    updated_at: string;
    portal_account?: Pick<ClientPortalAccount, 'id' | 'name' | 'slug' | 'software_name'> | null;
    assigned_profile?: { id: string; full_name: string | null; avatar_url: string | null } | null;
}

export interface ClientPortalSurvey {
    id: string;
    company_id: string;
    portal_account_id: string;
    portal_user_id?: string | null;
    respondent_name: string;
    respondent_email?: string | null;
    score_speed: number;
    score_quality: number;
    score_communication: number;
    score_portal_ux: number;
    nps_score: number;
    comment?: string | null;
    created_at: string;
}

export interface ClientRequestComment {
    id: string;
    request_id: string;
    author_type: 'client' | 'staff' | 'system';
    author_name: string;
    author_email?: string | null;
    is_internal: boolean;
    body: string;
    attachments: ClientRequestAttachment[];
    created_at: string;
}

export interface StatusMeta {
    key: ClientRequestStatus;
    label: string;
    clientLabel: string;
    shortDesc: string;
    isLocked: boolean;
    isOptional: boolean;
    isTerminal: boolean;
    badgeCls: string;
    dotCls: string;
    hexColor: string;
}

export const CLIENT_REQUEST_STATUS_ORDER: ClientRequestStatus[] = [
    'queued',
    'in_review',
    'in_progress',
    'waiting_client',
    'ready_for_approval',
    'completed',
];

export const CLIENT_REQUEST_STATUS_META: Record<ClientRequestStatus, StatusMeta> = {
    queued: {
        key: 'queued',
        label: 'En cola',
        clientLabel: 'En cola',
        shortDesc: 'Recibida — puedes arrastrar para elegir qué entra primero',
        isLocked: false,
        isOptional: false,
        isTerminal: false,
        badgeCls: 'bg-slate-100/80 text-slate-600 border-transparent',
        dotCls: 'bg-slate-400',
        hexColor: '#64748b',
    },
    in_review: {
        key: 'in_review',
        label: 'En revisión',
        clientLabel: 'En revisión',
        shortDesc: 'Equipo analizando y planificando — orden bloqueado',
        isLocked: true,
        isOptional: true,
        isTerminal: false,
        badgeCls: 'bg-sky-50/90 text-sky-700 border-transparent',
        dotCls: 'bg-sky-500',
        hexColor: '#0284c7',
    },
    in_progress: {
        key: 'in_progress',
        label: 'En progreso',
        clientLabel: 'En progreso',
        shortDesc: 'Equipo trabajando activamente — orden bloqueado',
        isLocked: true,
        isOptional: false,
        isTerminal: false,
        badgeCls: 'bg-blue-50/90 text-blue-700 border-transparent',
        dotCls: 'bg-blue-500',
        hexColor: '#2563eb',
    },
    waiting_client: {
        key: 'waiting_client',
        label: 'Esperando cliente',
        clientLabel: 'Esperando tu respuesta',
        shortDesc: 'Necesitamos tu confirmación o información para continuar',
        isLocked: true,
        isOptional: true,
        isTerminal: false,
        badgeCls: 'bg-amber-50/90 text-amber-800 border-transparent',
        dotCls: 'bg-amber-500',
        hexColor: '#d97706',
    },
    ready_for_approval: {
        key: 'ready_for_approval',
        label: 'Listo para aprobar',
        clientLabel: 'Listo para probar',
        shortDesc: 'Listo para tu validación y aprobación final',
        isLocked: true,
        isOptional: true,
        isTerminal: false,
        badgeCls: 'bg-teal-50/90 text-teal-700 border-transparent',
        dotCls: 'bg-teal-500',
        hexColor: '#0d9488',
    },
    completed: {
        key: 'completed',
        label: 'Completado',
        clientLabel: 'Completado',
        shortDesc: 'Entregado y cerrado',
        isLocked: true,
        isOptional: false,
        isTerminal: true,
        badgeCls: 'bg-emerald-50/90 text-emerald-700 border-transparent',
        dotCls: 'bg-emerald-500',
        hexColor: '#059669',
    },
};

export const CLIENT_REQUEST_TYPE_META: Record<ClientRequestType, {
    label: string;
    shortLabel: string;
    badgeCls: string;
    textCls: string;
    dotCls: string;
}> = {
    bug: {
        label: 'Error del sistema',
        shortLabel: 'Error',
        badgeCls: 'bg-rose-50/80 text-rose-700 border-transparent',
        textCls: 'text-rose-600/90',
        dotCls: 'bg-rose-500',
    },
    feature: {
        label: 'Mejora / Personalización',
        shortLabel: 'Mejora',
        badgeCls: 'bg-sky-50/80 text-sky-700 border-transparent',
        textCls: 'text-sky-600/90',
        dotCls: 'bg-sky-500',
    },
};

export const CLIENT_REQUEST_URGENCY_META: Record<ClientRequestUrgency, {
    label: string;
    badgeCls: string;
    inlineCls: string;
    dotCls: string;
}> = {
    critical: {
        label: 'Crítico',
        badgeCls: 'bg-rose-50/90 text-rose-700 border-rose-200/60',
        inlineCls: 'bg-rose-50/90 text-rose-700 px-2 py-0.5 rounded-md font-medium',
        dotCls: 'bg-rose-500',
    },
    high: {
        label: 'Alta',
        badgeCls: 'bg-amber-50/80 text-amber-800 border-transparent',
        inlineCls: 'text-amber-700 font-medium',
        dotCls: 'bg-amber-500',
    },
    normal: {
        label: 'Normal',
        badgeCls: 'bg-slate-100/80 text-slate-600 border-transparent',
        inlineCls: 'text-slate-500 font-normal',
        dotCls: 'bg-slate-300',
    },
    low: {
        label: 'Baja',
        badgeCls: 'bg-slate-50 text-slate-500 border-transparent',
        inlineCls: 'text-slate-400 font-normal',
        dotCls: 'bg-slate-300',
    },
};

const DISPLAY_ACRONYMS = new Set([
    'DTE', 'PDF', 'JSON', 'CSV', 'CCF', 'IVA', 'NIT', 'DUI', 'NRC', 'POS',
    'ERP', 'CRM', 'SIPLE', 'API', 'URL', 'OTP', 'NPS', 'CSAT', 'QA', 'SLA',
    'MH', 'XML', 'XLS', 'XLSX', 'ZIP', 'PNG', 'JPG', 'QR', 'ID', 'SQL',
    'FSE', 'NC', 'ND', 'FE', 'USD', 'CXC', 'CXP',
]);

const DISPLAY_PROPER_NOUNS: Record<string, string> = {
    hacienda: 'Hacienda',
    dashboard: 'Dashboard',
    excel: 'Excel',
    whatsapp: 'WhatsApp',
    anexo: 'Anexo',
    casilla: 'Casilla',
    argoz: 'Argoz',
    arias: 'Arias',
    'san miguel': 'San Miguel',
    'san salvador': 'San Salvador',
    'santa ana': 'Santa Ana',
};

/**
 * Non-destructive visual formatter for request titles.
 * Preserves 100% of original words, numbers, and codes verbatim.
 * Only softens screaming ALL-CAPS strings (>= 85% uppercase letters) into
 * clean sentence case while keeping technical acronyms (DTE, PDF, CCF, SIPLE...) intact.
 */
export function formatDisplayTitle(raw?: string | null): string {
    const clean = String(raw || '').trim();
    if (!clean) return '';
    const letters = clean.match(/[A-Za-zÁÉÍÓÚÜÑáéíóúüñ]/g);
    if (!letters || letters.length < 8) return clean;
    const upperCount = letters.filter(ch => ch === ch.toUpperCase() && ch !== ch.toLowerCase()).length;
    if (upperCount / letters.length < 0.85) return clean;

    let out = clean.toLowerCase();
    // Capitalize first letter of string and letter immediately after sentence boundary (. ! ? : —)
    out = out.replace(/^([^A-Za-zÁÉÍÓÚÜÑáéíóúüñ]*)([a-záéíóúüñ])/, (_, pre, ch) => `${pre}${ch.toUpperCase()}`);
    out = out.replace(/([.!?]\s+)([a-záéíóúüñ])/g, (_, sep, ch) => `${sep}${ch.toUpperCase()}`);

    // Restore multi-word proper nouns first
    for (const [k, v] of Object.entries(DISPLAY_PROPER_NOUNS)) {
        if (k.includes(' ')) {
            out = out.replace(new RegExp(`\\b${k}\\b`, 'gi'), v);
        }
    }

    // Restore technical acronyms & single-word proper nouns
    out = out.replace(/\b([a-záéíóúüñ]{2,})\b/gi, (word) => {
        const up = word.toUpperCase();
        if (DISPLAY_ACRONYMS.has(up)) return up;
        const low = word.toLowerCase();
        if (DISPLAY_PROPER_NOUNS[low]) return DISPLAY_PROPER_NOUNS[low];
        return word;
    });

    return out;
}

export const ALLOWED_REQUEST_MIME_TYPES = [
    'image/png',
    'image/jpeg',
    'image/jpg',
    'image/webp',
    'image/gif',
    'application/pdf',
    'application/msword',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'application/vnd.ms-excel',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    'text/csv',
    'text/plain',
    'application/zip',
    'application/x-zip-compressed',
];

export const MAX_REQUEST_FILE_BYTES = 15 * 1024 * 1024; // 15 MB

/**
 * Only 'queued' requests can be reordered by the client.
 * Once the team starts reviewing, planning, or building, the order is LOCKED.
 */
export function canClientReorderStatus(status: ClientRequestStatus): boolean {
    return status === 'queued';
}

/**
 * Clients may edit priority/urgency, title, description, type, module, or attachments
 * ONLY while the request is still untouched in 'queued' ("En cola").
 * Once the team picks it up (in_review / in_progress / waiting_client / ready_for_approval / completed),
 * editing is strictly locked to preserve scope integrity.
 */
export function canClientEditRequest(status: ClientRequestStatus): boolean {
    return status === 'queued';
}

export interface ClientEditableRequestFields {
    title: string;
    description: string;
    request_type: ClientRequestType;
    module_name: string | null;
    urgency: ClientRequestUrgency;
    attachments_count: number;
}

/**
 * Builds a concise Spanish audit summary listing ONLY fields modified by the client
 * while a request is still in 'queued'. Returns null when nothing actually changed.
 */
export function buildClientEditChanges(
    before: ClientEditableRequestFields,
    after: Partial<ClientEditableRequestFields>
): string[] {
    const changes: string[] = [];
    if (after.urgency && after.urgency !== before.urgency) {
        const fromLbl = CLIENT_REQUEST_URGENCY_META[before.urgency]?.label || before.urgency;
        const toLbl = CLIENT_REQUEST_URGENCY_META[after.urgency]?.label || after.urgency;
        changes.push(`Prioridad ${fromLbl} → ${toLbl}`);
    }
    if (after.request_type && after.request_type !== before.request_type) {
        const fromLbl = CLIENT_REQUEST_TYPE_META[before.request_type]?.shortLabel || before.request_type;
        const toLbl = CLIENT_REQUEST_TYPE_META[after.request_type]?.shortLabel || after.request_type;
        changes.push(`Tipo ${fromLbl} → ${toLbl}`);
    }
    if (after.module_name !== undefined && (after.module_name || null) !== (before.module_name || null)) {
        changes.push(`Módulo ${before.module_name || 'General'} → ${after.module_name || 'General'}`);
    }
    if (after.title !== undefined && after.title.trim() !== before.title.trim()) {
        changes.push('Título actualizado');
    }
    if (after.description !== undefined && after.description.trim() !== before.description.trim()) {
        changes.push('Detalle actualizado');
    }
    if (
        typeof after.attachments_count === 'number' &&
        after.attachments_count !== before.attachments_count
    ) {
        changes.push(`Adjuntos (${before.attachments_count} → ${after.attachments_count})`);
    }
    return changes;
}

/**
 * Validates and computes new 1-based client priority ranks for queued items ONLY.
 * Throws if any locked (in_review / in_progress / waiting_client / ready_for_approval / completed)
 * request ID is included in the reorder payload.
 */
export function computeReorderedQueue<T extends { id: string; status: ClientRequestStatus; client_priority_rank: number }>(
    allRequests: T[],
    orderedQueuedIds: string[]
): Array<{ id: string; client_priority_rank: number }> {
    const byId = new Map<string, T>();
    const queuedIds = new Set<string>();
    for (const r of allRequests) {
        byId.set(r.id, r);
        if (canClientReorderStatus(r.status)) {
            queuedIds.add(r.id);
        }
    }

    const seen = new Set<string>();
    const result: Array<{ id: string; client_priority_rank: number }> = [];

    for (const id of orderedQueuedIds) {
        const item = byId.get(id);
        if (!item) continue;
        if (!canClientReorderStatus(item.status)) {
            throw new Error(
                `LOCKED_STATUS: La solicitud está en "${CLIENT_REQUEST_STATUS_META[item.status].clientLabel}" y su orden está bloqueado.`
            );
        }
        if (seen.has(id)) continue;
        seen.add(id);
        result.push({ id, client_priority_rank: result.length + 1 });
    }

    // Append any remaining queued items not explicitly listed (preserves existing relative order)
    const remaining = allRequests
        .filter(r => queuedIds.has(r.id) && !seen.has(r.id))
        .sort((a, b) => a.client_priority_rank - b.client_priority_rank);

    for (const r of remaining) {
        result.push({ id: r.id, client_priority_rank: result.length + 1 });
    }

    return result;
}

/**
 * Builds the clean client progress stepper:
 * - Standard bugs/requests show a crisp 3-step bar: En cola → En progreso → Completado.
 * - Optional stages (En revisión, Esperando tu respuesta, Listo para probar) only appear
 *   when actually used on that request so simple bugs never look bureaucratic.
 */
export function getClientVisibleSteps(
    currentStatus: ClientRequestStatus,
    requestType: ClientRequestType
): Array<{ key: ClientRequestStatus; label: string; state: 'done' | 'current' | 'upcoming' }> {
    const steps: ClientRequestStatus[] = ['queued'];
    if (currentStatus === 'in_review') {
        steps.push('in_review');
    }
    steps.push('in_progress');
    if (currentStatus === 'waiting_client') {
        steps.push('waiting_client');
    }
    if (currentStatus === 'ready_for_approval' || (requestType === 'feature' && currentStatus === 'in_review')) {
        steps.push('ready_for_approval');
    }
    steps.push('completed');

    const currentIdx = steps.indexOf(currentStatus);
    return steps.map((key, idx) => ({
        key,
        label: CLIENT_REQUEST_STATUS_META[key].clientLabel,
        state:
            currentStatus === 'completed'
                ? 'done'
                : idx < currentIdx
                    ? 'done'
                    : idx === currentIdx
                        ? 'current'
                        : 'upcoming',
    }));
}

/**
 * Checks whether an email address is authorized to request an OTP code for a client portal account.
 * Supports explicit user whitelist AND corporate domain wildcard (e.g. "empresa.com" or "@empresa.com").
 */
export function isEmailAuthorizedForPortal(
    email: string,
    activeUserEmails: string[],
    allowedDomains: string[]
): boolean {
    const normalized = String(email || '').trim().toLowerCase();
    if (!normalized || !normalized.includes('@')) return false;

    if (activeUserEmails.some(u => String(u || '').trim().toLowerCase() === normalized)) {
        return true;
    }

    const domain = normalized.split('@')[1];
    if (!domain) return false;

    return (allowedDomains || []).some(raw => {
        const clean = String(raw || '').trim().toLowerCase().replace(/^@/, '');
        return Boolean(clean && clean === domain);
    });
}

/**
 * Formats sequential per-client request codes (SOL-001, SOL-002...).
 */
export function formatRequestCode(sequenceNumber: number): string {
    const safe = Math.max(1, Math.floor(sequenceNumber || 1));
    return `SOL-${String(safe).padStart(3, '0')}`;
}

/**
 * Generates a clean URL slug from a company name.
 */
export function slugifyPortalName(name: string): string {
    return String(name || '')
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '')
        .slice(0, 48);
}

/**
 * Splits a company's requests cleanly into the 3 UX zones:
 * - activeLocked: in_review / in_progress / waiting_client / ready_for_approval (cannot reorder)
 * - queued: En cola, sorted by client_priority_rank ascending (client can Drag & Drop!)
 * - completed: closed history, sorted newest completed first
 */
export function partitionClientRequests<T extends Pick<ClientRequestItem, 'id' | 'status' | 'client_priority_rank' | 'updated_at' | 'completed_at'>>(
    requests: T[]
): { activeLocked: T[]; queued: T[]; completed: T[] } {
    const activePriority: Record<string, number> = {
        ready_for_approval: 0,
        waiting_client: 1,
        in_progress: 2,
        in_review: 3,
    };

    const activeLocked: T[] = [];
    const queued: T[] = [];
    const completed: T[] = [];

    for (const req of requests || []) {
        if (req.status === 'queued') {
            queued.push(req);
        } else if (req.status === 'completed') {
            completed.push(req);
        } else {
            activeLocked.push(req);
        }
    }

    activeLocked.sort((a, b) => {
        const pa = activePriority[a.status] ?? 9;
        const pb = activePriority[b.status] ?? 9;
        if (pa !== pb) return pa - pb;
        return new Date(b.updated_at).getTime() - new Date(a.updated_at).getTime();
    });

    queued.sort((a, b) => a.client_priority_rank - b.client_priority_rank);

    completed.sort((a, b) => {
        const ta = new Date(a.completed_at || a.updated_at).getTime();
        const tb = new Date(b.completed_at || b.updated_at).getTime();
        return tb - ta;
    });

    return { activeLocked, queued, completed };
}

export const NEW_CLIENT_REQUEST_WINDOW_HOURS = 24;

/**
 * Flags freshly arrived unhandled requests so the support team immediately
 * distinguishes new incoming items from existing backlog.
 * Automatically clears as soon as the team assigns someone, sets a delivery date,
 * or moves the request out of `queued`.
 */
export function isNewClientRequest(
    req: Pick<ClientRequestItem, 'status' | 'assigned_to' | 'due_date' | 'requested_at' | 'created_at'>,
    nowMs = Date.now(),
    windowHours = NEW_CLIENT_REQUEST_WINDOW_HOURS
): boolean {
    if (req.status !== 'queued') return false;
    if (req.assigned_to || req.due_date) return false;
    // Explicitly undated historical imports (requested_at === null) must not show as "NUEVA"
    if (req.requested_at === null) return false;
    const rawTs = req.requested_at || req.created_at;
    if (!rawTs) return false;
    const ts = new Date(rawTs).getTime();
    if (Number.isNaN(ts)) return false;
    const ageMs = nowMs - ts;
    return ageMs >= -60_000 && ageMs <= windowHours * 60 * 60 * 1000;
}

/**
 * Pure chain-sync status mapping helpers (mirrors PostgreSQL triggers in
 * 20261202000000_client_requests_tickets_chain_sync.sql).
 */
export type LinkedTicketStatus = 'new' | 'open' | 'pending' | 'resolved' | 'closed';

export function mapTicketStatusToClientRequest(
    ticketStatus: LinkedTicketStatus,
    requestType: ClientRequestType,
    currentReqStatus: ClientRequestStatus = 'queued',
    alreadyApproved = false
): ClientRequestStatus {
    switch (ticketStatus) {
        case 'new':
            return currentReqStatus === 'in_review' ? 'in_review' : 'queued';
        case 'open':
            return currentReqStatus === 'in_review' ? 'in_review' : 'in_progress';
        case 'pending':
            return 'waiting_client';
        case 'resolved':
            if (!alreadyApproved && (requestType === 'feature' || currentReqStatus === 'ready_for_approval')) {
                return 'ready_for_approval';
            }
            return 'completed';
        case 'closed':
            return 'completed';
        default:
            return currentReqStatus;
    }
}

export function mapClientRequestStatusToTicket(reqStatus: ClientRequestStatus): LinkedTicketStatus {
    switch (reqStatus) {
        case 'queued':
            return 'new';
        case 'in_review':
        case 'in_progress':
            return 'open';
        case 'waiting_client':
            return 'pending';
        case 'ready_for_approval':
            return 'resolved';
        case 'completed':
            return 'closed';
        default:
            return 'new';
    }
}

function toElSalvadorDateKey(iso?: string | null): string {
    if (!iso) return '';
    if (/^\d{4}-\d{2}-\d{2}$/.test(iso)) return iso;
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return iso.slice(0, 10);
    try {
        const parts = new Intl.DateTimeFormat('en-CA', {
            timeZone: 'America/El_Salvador',
            year: 'numeric',
            month: '2-digit',
            day: '2-digit',
        }).formatToParts(d);
        const y = parts.find(p => p.type === 'year')?.value;
        const m = parts.find(p => p.type === 'month')?.value;
        const day = parts.find(p => p.type === 'day')?.value;
        return y && m && day ? `${y}-${m}-${day}` : iso.slice(0, 10);
    } catch {
        return iso.slice(0, 10);
    }
}

/**
 * Anti-spam rule: only email external clients when a ticket moves to a
 * meaningful customer-facing milestone (never on raw 'new' or no-op saves).
 */
export function shouldNotifyClientOnTicketChange(params: {
    previousStatus: LinkedTicketStatus;
    nextStatus: LinkedTicketStatus;
    previousDueDate?: string | null;
    nextDueDate?: string | null;
}): boolean {
    const statusChanged = params.previousStatus !== params.nextStatus;
    const prevDay = toElSalvadorDateKey(params.previousDueDate);
    const nextDay = toElSalvadorDateKey(params.nextDueDate);
    const dueChanged = prevDay !== nextDay && Boolean(nextDay);
    if (statusChanged && ['open', 'pending', 'resolved', 'closed'].includes(params.nextStatus)) {
        return true;
    }
    return dueChanged;
}

export type PortalSectionFilter = 'all' | 'in_progress' | 'queued' | 'attention';

export type PortalViewState =
    | 'boot_loading'
    | 'portal_error'
    | 'restoring_session'
    | 'session_error'
    | 'login'
    | 'board';

/**
 * Pure state machine for the external Client Requests Portal screen lifecycle.
 * Prevents the F5 flash of the OTP login screen whenever a stored session token
 * is present and still hydrating `user` via `listRequests`.
 */
export function resolvePortalViewState(input: {
    bootLoading: boolean;
    hasPortalInfo: boolean;
    portalError: string | null;
    hasSessionToken: boolean;
    hasUser: boolean;
    sessionLoadError: string | null;
}): PortalViewState {
    if (input.portalError && !input.hasPortalInfo) return 'portal_error';
    if (input.hasSessionToken && !input.hasUser) {
        return input.sessionLoadError ? 'session_error' : 'restoring_session';
    }
    if (input.bootLoading && !input.hasPortalInfo) return 'boot_loading';
    if (!input.hasPortalInfo) return 'portal_error';
    if (!input.hasSessionToken || !input.hasUser) return 'login';
    return 'board';
}

/**
 * Pure visibility resolver for the external Client Requests Portal summary pills
 * (`en curso`, `en cola`, `por revisar`, `completadas`) and main tabs (`Activas`, `Completadas`).
 */
export function resolvePortalVisibleSections(
    activeTab: 'active' | 'completed',
    sectionFilter: PortalSectionFilter
): {
    showLocked: boolean;
    showQueued: boolean;
    showCompleted: boolean;
    onlyAttention: boolean;
} {
    if (activeTab === 'completed') {
        return { showLocked: false, showQueued: false, showCompleted: true, onlyAttention: false };
    }
    if (sectionFilter === 'in_progress') {
        return { showLocked: true, showQueued: false, showCompleted: false, onlyAttention: false };
    }
    if (sectionFilter === 'queued') {
        return { showLocked: false, showQueued: true, showCompleted: false, onlyAttention: false };
    }
    if (sectionFilter === 'attention') {
        return { showLocked: true, showQueued: false, showCompleted: false, onlyAttention: true };
    }
    return { showLocked: true, showQueued: true, showCompleted: false, onlyAttention: false };
}

/**
 * Moves an existing queued request ID to position #1 cleanly.
 */
export function moveQueueItemToTop(orderedQueuedIds: string[], targetId: string): string[] {
    if (!orderedQueuedIds.includes(targetId)) return orderedQueuedIds;
    if (orderedQueuedIds[0] === targetId) return orderedQueuedIds;
    return [targetId, ...orderedQueuedIds.filter((id) => id !== targetId)];
}

// ─── LIVE ANTI-DUPLICATE SIMILARITY RADAR (CLIENT + ADMIN) ───────────────────

const SIMILARITY_STOP_WORDS = new Set([
    'para', 'con', 'los', 'las', 'una', 'uno', 'unos', 'unas', 'del', 'que', 'como',
    'por', 'este', 'esta', 'estos', 'estas', 'pero', 'todos', 'todas', 'donde', 'cuando',
    'debe', 'deberia', 'sistema', 'error', 'mejora', 'solicitud', 'solicito', 'solicitamos',
    'mostrar', 'muestra', 'agregar', 'crear', 'permitir', 'habilitar', 'necesita', 'necesitamos',
    'actualmente', 'solo', 'solamente', 'mas', 'sin', 'sobre', 'desde', 'hasta', 'hacia',
    'entre', 'dentro', 'fuera', 'cada', 'otro', 'otra', 'otros', 'otras', 'mismo', 'misma',
    'tener', 'poder', 'hacer', 'realizar', 'generar', 'aplicar', 'revisar', 'corregir',
    'ajustar', 'verificar', 'cambiar', 'cambio', 'apartado', 'ventana', 'pantalla', 'opcion',
    'favor', 'ejemplo', 'puede', 'pueda', 'esta', 'estan', 'esto', 'estoy', 'aqui', 'junto',
    'lugar', 'todas', 'todos', 'cual', 'cuales', 'porque', 'sean', 'esta', 'estos', 'datos',
    'informacion', 'proceso', 'archivos', 'archivo', 'lista', 'listado', 'nuevo', 'nueva',
]);

const SHORT_DOMAIN_TOKENS = new Set(['dte', 'ccf', 'csv', 'pdf', 'cxc', 'dui', 'iva', 'erp', 'pos', 'api']);

function normalizeSimilarityText(input: string): string {
    return String(input || '')
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase()
        .replace(/[^a-z0-9\s]/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();
}

function stemSpanishLite(word: string): string {
    if (word.length <= 4) return word;
    if (word.endsWith('ciones')) return word.slice(0, -2);
    if (word.endsWith('es') && word.length >= 6) return word.slice(0, -2);
    if (word.endsWith('s') && word.length >= 5) return word.slice(0, -1);
    return word;
}

export function extractSimilarityTokens(text: string): { words: Set<string>; codes: Set<string> } {
    const clean = normalizeSimilarityText(text);
    const words = new Set<string>();
    const codes = new Set<string>();
    for (const raw of clean.split(' ')) {
        if (!raw) continue;
        if (/^\d{2,6}$/.test(raw)) {
            codes.add(raw);
            words.add(raw);
            continue;
        }
        if (SHORT_DOMAIN_TOKENS.has(raw)) {
            codes.add(raw);
            words.add(raw);
            continue;
        }
        if (raw.length < 4 || SIMILARITY_STOP_WORDS.has(raw)) continue;
        const stemmed = stemSpanishLite(raw);
        if (stemmed.length >= 3 && !SIMILARITY_STOP_WORDS.has(stemmed)) {
            words.add(stemmed);
        }
    }
    return { words, codes };
}

export interface SimilarRequestMatch<T> {
    request: T;
    score: number;
    sharedTerms: string[];
}

export function scoreRequestSimilarity(
    titleA: string,
    moduleA: string | null | undefined,
    titleB: string,
    moduleB: string | null | undefined
): { score: number; sharedTerms: string[] } {
    const a = extractSimilarityTokens(titleA);
    const b = extractSimilarityTokens(titleB);
    if (a.words.size === 0 || b.words.size === 0) {
        return { score: 0, sharedTerms: [] };
    }

    const sharedWords: string[] = [];
    for (const w of a.words) {
        if (b.words.has(w)) sharedWords.push(w);
    }
    const sharedCodes: string[] = [];
    for (const c of a.codes) {
        if (b.codes.has(c)) sharedCodes.push(c);
    }

    // Require at least 2 meaningful shared terms (or 1 numeric/domain code + 1 shared word)
    if (sharedWords.length < 2) {
        return { score: 0, sharedTerms: [] };
    }

    const minSize = Math.min(a.words.size, b.words.size);
    const unionSize = a.words.size + b.words.size - sharedWords.length;
    const jaccard = unionSize > 0 ? sharedWords.length / unionSize : 0;
    const containment = minSize > 0 ? sharedWords.length / minSize : 0;
    const codeBonus = Math.min(0.24, sharedCodes.length * 0.14);
    const sameModule =
        moduleA && moduleB && normalizeSimilarityText(moduleA) === normalizeSimilarityText(moduleB);
    const moduleBonus = sameModule ? 0.08 : 0;

    const score = Math.min(1, Number((jaccard * 0.55 + containment * 0.45 + codeBonus + moduleBonus).toFixed(3)));
    return { score, sharedTerms: sharedWords.slice(0, 5) };
}

/**
 * Real-time client-side similarity radar for "+ Nueva solicitud":
 * Surfaces up to 3 closely related existing requests so teammates upvote (+1)
 * instead of opening duplicate tickets.
 */
export function findSimilarClientRequests<
    T extends {
        id: string;
        title: string;
        description?: string;
        module_name?: string | null;
        status: ClientRequestStatus;
        merged_into_request_id?: string | null;
    }
>(
    queryTitle: string,
    queryModule: string | null | undefined,
    existingRequests: T[],
    options: { excludeId?: string; minScore?: number; limit?: number } = {}
): Array<SimilarRequestMatch<T>> {
    const cleanQuery = queryTitle.trim();
    if (cleanQuery.length < 5) return [];

    const minScore = options.minScore ?? 0.34;
    const limit = options.limit ?? 3;
    const matches: Array<SimilarRequestMatch<T>> = [];

    for (const req of existingRequests) {
        if (options.excludeId && req.id === options.excludeId) continue;
        if (req.merged_into_request_id) continue;

        const res = scoreRequestSimilarity(cleanQuery, queryModule, req.title, req.module_name);
        if (res.score >= minScore) {
            matches.push({ request: req, score: res.score, sharedTerms: res.sharedTerms });
        }
    }

    return matches
        .sort((a, b) => {
            // Prefer active items over completed on close ties
            const aActive = a.request.status !== 'completed' ? 0.05 : 0;
            const bActive = b.request.status !== 'completed' ? 0.05 : 0;
            return b.score + bActive - (a.score + aActive);
        })
        .slice(0, limit);
}

export interface DuplicateRequestPair<T> {
    primary: T;
    secondary: T;
    score: number;
    sharedTerms: string[];
}

/**
 * Admin-side Duplicate Radar for /support/solicitudes:
 * Scans active requests within each client portal account and flags high-confidence
 * overlapping pairs for 1-click atomic consolidation.
 */
export function detectSimilarRequestPairs<
    T extends {
        id: string;
        portal_account_id: string;
        request_code: string;
        title: string;
        module_name?: string | null;
        status: ClientRequestStatus;
        client_priority_rank: number;
        upvote_count?: number;
        merged_into_request_id?: string | null;
        created_at: string;
    }
>(requests: T[], minScore = 0.44): Array<DuplicateRequestPair<T>> {
    const active = requests.filter((r) => r.status !== 'completed' && !r.merged_into_request_id);
    const byAccount = new Map<string, T[]>();
    for (const r of active) {
        const list = byAccount.get(r.portal_account_id) || [];
        list.push(r);
        byAccount.set(r.portal_account_id, list);
    }

    const pairs: Array<DuplicateRequestPair<T>> = [];
    for (const group of byAccount.values()) {
        for (let i = 0; i < group.length; i++) {
            for (let j = i + 1; j < group.length; j++) {
                const a = group[i];
                const b = group[j];
                const { score, sharedTerms } = scoreRequestSimilarity(
                    a.title,
                    a.module_name,
                    b.title,
                    b.module_name
                );
                // Avoid false positives on numbered sibling cases (e.g. "código 539" vs "código 5253")
                const codesA = extractSimilarityTokens(a.title).codes;
                const codesB = extractSimilarityTokens(b.title).codes;
                const numA = Array.from(codesA).filter((c) => /^\d{3,6}$/.test(c));
                const numB = Array.from(codesB).filter((c) => /^\d{3,6}$/.test(c));
                const hasDisjointLargeCodes =
                    numA.length > 0 && numB.length > 0 && !numA.some((c) => numB.includes(c));
                if (hasDisjointLargeCodes) continue;

                if (score >= minScore) {
                    // Prefer non-queued / earlier / more upvoted item as suggested primary
                    const aWeight =
                        (a.status !== 'queued' ? 100 : 0) +
                        (a.upvote_count || 0) * 5 -
                        new Date(a.created_at).getTime() / 1e13;
                    const bWeight =
                        (b.status !== 'queued' ? 100 : 0) +
                        (b.upvote_count || 0) * 5 -
                        new Date(b.created_at).getTime() / 1e13;
                    const [primary, secondary] = aWeight >= bWeight ? [a, b] : [b, a];
                    pairs.push({ primary, secondary, score, sharedTerms });
                }
            }
        }
    }

    return pairs.sort((a, b) => b.score - a.score);
}

// ─── 2-LEVEL SATISFACTION ENGINE (MICRO-CSAT + 5-QUESTION EXECUTIVE SURVEY) ──

export const CSAT_POSITIVE_TAGS = [
    'Rápido',
    'Exacto a lo pedido',
    'Buena comunicación',
    'Fácil de usar',
] as const;

export const CSAT_IMPROVE_TAGS = [
    'Demoró mucho',
    'Faltó detalle',
    'Faltó comunicación',
    'Requirió ajustes',
] as const;

export const EXECUTIVE_SURVEY_PILLARS = [
    {
        key: 'score_speed' as const,
        label: '1. Velocidad de atención',
        question: '¿Qué tan rápido tomamos y atendimos tus solicitudes?',
    },
    {
        key: 'score_quality' as const,
        label: '2. Calidad de la solución',
        question: '¿Las entregas quedaron bien resueltas a la primera?',
    },
    {
        key: 'score_communication' as const,
        label: '3. Comunicación y visibilidad',
        question: '¿Sentiste claridad en los avances y fechas de entrega?',
    },
    {
        key: 'score_portal_ux' as const,
        label: '4. Experiencia del Portal',
        question: '¿Te resulta más fácil y ordenado que Excel o WhatsApp?',
    },
] as const;

export interface PortalSatisfactionSummary {
    ratedDeliveries: number;
    avgDeliveryCsat: number | null;
    lowRatingAlerts: number;
    surveyCount: number;
    avgSurveyStars: number | null;
    npsScore: number | null;
}

export function computePortalSatisfactionSummary(
    requests: Array<{ csat_rating?: number | null }>,
    surveys: Array<{
        score_speed: number;
        score_quality: number;
        score_communication: number;
        score_portal_ux: number;
        nps_score: number;
    }>
): PortalSatisfactionSummary {
    const ratings = requests
        .map((r) => r.csat_rating)
        .filter((n): n is number => typeof n === 'number' && n >= 1 && n <= 5);
    const ratedDeliveries = ratings.length;
    const avgDeliveryCsat =
        ratedDeliveries > 0
            ? Number((ratings.reduce((acc, n) => acc + n, 0) / ratedDeliveries).toFixed(1))
            : null;
    const lowRatingAlerts = ratings.filter((n) => n <= 3).length;

    const surveyCount = surveys.length;
    const avgSurveyStars =
        surveyCount > 0
            ? Number(
                  (
                      surveys.reduce(
                          (acc, s) =>
                              acc +
                              (s.score_speed +
                                  s.score_quality +
                                  s.score_communication +
                                  s.score_portal_ux) /
                                  4,
                          0
                      ) / surveyCount
                  ).toFixed(1)
              )
            : null;

    let npsScore: number | null = null;
    if (surveyCount > 0) {
        const promoters = surveys.filter((s) => s.nps_score >= 9).length;
        const detractors = surveys.filter((s) => s.nps_score <= 6).length;
        npsScore = Math.round(((promoters - detractors) / surveyCount) * 100);
    }

    return {
        ratedDeliveries,
        avgDeliveryCsat,
        lowRatingAlerts,
        surveyCount,
        avgSurveyStars,
        npsScore,
    };
}
