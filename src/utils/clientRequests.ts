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
    requested_at: string;
    created_at: string;
    updated_at: string;
    portal_account?: Pick<ClientPortalAccount, 'id' | 'name' | 'slug' | 'software_name'> | null;
    assigned_profile?: { id: string; full_name: string | null; avatar_url: string | null } | null;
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
        badgeCls: 'bg-slate-100 text-slate-700 border-slate-200',
        dotCls: 'bg-slate-400',
        hexColor: '#475569',
    },
    in_review: {
        key: 'in_review',
        label: 'En revisión',
        clientLabel: 'En revisión',
        shortDesc: 'Equipo analizando y planificando — orden bloqueado',
        isLocked: true,
        isOptional: true,
        isTerminal: false,
        badgeCls: 'bg-violet-50 text-violet-700 border-violet-200',
        dotCls: 'bg-violet-500',
        hexColor: '#6d28d9',
    },
    in_progress: {
        key: 'in_progress',
        label: 'En progreso',
        clientLabel: 'En progreso',
        shortDesc: 'Equipo trabajando activamente — orden bloqueado',
        isLocked: true,
        isOptional: false,
        isTerminal: false,
        badgeCls: 'bg-blue-50 text-blue-700 border-blue-200',
        dotCls: 'bg-blue-500',
        hexColor: '#1d4ed8',
    },
    waiting_client: {
        key: 'waiting_client',
        label: 'Esperando cliente',
        clientLabel: 'Esperando tu respuesta',
        shortDesc: 'Necesitamos tu confirmación o información para continuar',
        isLocked: true,
        isOptional: true,
        isTerminal: false,
        badgeCls: 'bg-amber-50 text-amber-800 border-amber-200',
        dotCls: 'bg-amber-500',
        hexColor: '#b45309',
    },
    ready_for_approval: {
        key: 'ready_for_approval',
        label: 'Listo para aprobar',
        clientLabel: 'Listo para probar',
        shortDesc: 'Listo para tu validación y aprobación final',
        isLocked: true,
        isOptional: true,
        isTerminal: false,
        badgeCls: 'bg-teal-50 text-teal-700 border-teal-200',
        dotCls: 'bg-teal-500',
        hexColor: '#0f766e',
    },
    completed: {
        key: 'completed',
        label: 'Completado',
        clientLabel: 'Completado',
        shortDesc: 'Entregado y cerrado',
        isLocked: true,
        isOptional: false,
        isTerminal: true,
        badgeCls: 'bg-emerald-50 text-emerald-700 border-emerald-200',
        dotCls: 'bg-emerald-500',
        hexColor: '#047857',
    },
};

export const CLIENT_REQUEST_TYPE_META: Record<ClientRequestType, {
    label: string;
    shortLabel: string;
    badgeCls: string;
    dotCls: string;
}> = {
    bug: {
        label: 'Error del sistema',
        shortLabel: 'Error',
        badgeCls: 'bg-rose-50 text-rose-700 border-rose-200',
        dotCls: 'bg-rose-500',
    },
    feature: {
        label: 'Mejora / Personalización',
        shortLabel: 'Mejora',
        badgeCls: 'bg-indigo-50 text-indigo-700 border-indigo-200',
        dotCls: 'bg-indigo-500',
    },
};

export const CLIENT_REQUEST_URGENCY_META: Record<ClientRequestUrgency, {
    label: string;
    badgeCls: string;
    dotCls: string;
}> = {
    critical: {
        label: 'Crítico',
        badgeCls: 'bg-rose-50 text-rose-700 border-rose-200',
        dotCls: 'bg-rose-500',
    },
    high: {
        label: 'Alta',
        badgeCls: 'bg-amber-50 text-amber-800 border-amber-200',
        dotCls: 'bg-amber-500',
    },
    normal: {
        label: 'Normal',
        badgeCls: 'bg-slate-100 text-slate-600 border-slate-200',
        dotCls: 'bg-slate-400',
    },
    low: {
        label: 'Baja',
        badgeCls: 'bg-slate-50 text-slate-500 border-slate-200',
        dotCls: 'bg-slate-300',
    },
};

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
