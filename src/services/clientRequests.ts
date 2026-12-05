import { supabase } from './supabase';
import {
    ALLOWED_REQUEST_MIME_TYPES,
    MAX_REQUEST_FILE_BYTES,
    type ClientPortalAccount,
    type ClientPortalSurvey,
    type ClientPortalUser,
    type ClientRequestAttachment,
    type ClientRequestComment,
    type ClientRequestItem,
    type ClientRequestStatus,
    type ClientRequestType,
    type ClientRequestUrgency,
} from '../utils/clientRequests';

const FUNCTION_NAME = 'client-requests-portal';

async function callPortalEdge<T = any>(body: Record<string, any>, withAuth = false): Promise<T> {
    const headers: Record<string, string> = {
        'Content-Type': 'application/json',
        apikey: import.meta.env.VITE_SUPABASE_ANON_KEY || '',
    };
    if (withAuth) {
        const { data: { session } } = await supabase.auth.getSession();
        if (session?.access_token) {
            headers.Authorization = `Bearer ${session.access_token}`;
        }
    }
    const res = await fetch(
        `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/${FUNCTION_NAME}`,
        {
            method: 'POST',
            headers,
            body: JSON.stringify(body),
        }
    );
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
        const err: any = new Error(data?.message || data?.error || `Error ${res.status}`);
        err.code = data?.error;
        err.status = res.status;
        throw err;
    }
    return data as T;
}

export function revokeAttachmentPreviewUrls(attachments: Array<{ signed_url?: string | null }> | null | undefined) {
    if (!Array.isArray(attachments)) return;
    for (const att of attachments) {
        if (att?.signed_url && att.signed_url.startsWith('blob:')) {
            try {
                URL.revokeObjectURL(att.signed_url);
            } catch {
                // ignore
            }
        }
    }
}

export function validateUploadFile(file: File): string | null {
    const mime = file.type || 'application/octet-stream';
    if (!ALLOWED_REQUEST_MIME_TYPES.includes(mime)) {
        return `Formato no permitido (${file.name}). Usa imágenes, PDF, Word, Excel, CSV, TXT o ZIP.`;
    }
    if (file.size > MAX_REQUEST_FILE_BYTES) {
        return `"${file.name}" supera el máximo permitido de 15 MB.`;
    }
    return null;
}

/**
 * Extracts pasted images & files from a React ClipboardEvent (Ctrl+V).
 */
export function extractFilesFromClipboard(clipboardData: DataTransfer | null): File[] {
    if (!clipboardData) return [];
    const files: File[] = [];
    if (clipboardData.items) {
        for (let i = 0; i < clipboardData.items.length; i++) {
            const item = clipboardData.items[i];
            if (item.kind === 'file') {
                const f = item.getAsFile();
                if (f) {
                    // Give pasted screenshots a friendly timestamped filename
                    const hasName = f.name && f.name !== 'image.png';
                    if (hasName) {
                        files.push(f);
                    } else {
                        const ext = (f.type.split('/')[1] || 'png').replace('jpeg', 'jpg');
                        const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
                        files.push(new File([f], `captura-${stamp}.${ext}`, { type: f.type || 'image/png' }));
                    }
                }
            }
        }
    }
    if (files.length === 0 && clipboardData.files && clipboardData.files.length > 0) {
        for (let i = 0; i < clipboardData.files.length; i++) {
            files.push(clipboardData.files[i]);
        }
    }
    return files;
}

// ─── EXTERNAL CLIENT PORTAL API ───────────────────────────────────────────────

export const externalPortalService = {
    getSessionStorageKey(slug: string) {
        return `arias_client_req_session_${slug.toLowerCase()}`;
    },

    getStoredSessionToken(slug: string): string | null {
        try {
            return localStorage.getItem(this.getSessionStorageKey(slug));
        } catch {
            return null;
        }
    },

    saveSessionToken(slug: string, token: string) {
        try {
            localStorage.setItem(this.getSessionStorageKey(slug), token);
        } catch {}
    },

    clearSessionToken(slug: string) {
        try {
            localStorage.removeItem(this.getSessionStorageKey(slug));
        } catch {}
    },

    async getPortalInfo(slug: string) {
        return callPortalEdge<{
            account: {
                id: string;
                name: string;
                slug: string;
                software_name: string;
                modules: string[];
                logo_url: string | null;
                accent_color: string;
                provider_name: string;
            };
        }>({ action: 'get_portal_info', slug });
    },

    async requestOtp(slug: string, email: string, fullName?: string) {
        return callPortalEdge<{
            success: boolean;
            needs_name: boolean;
            expires_in_minutes: number;
        }>({ action: 'request_otp', slug, email, full_name: fullName });
    },

    async verifyOtp(slug: string, email: string, code: string, fullName?: string) {
        return callPortalEdge<{
            session_token: string;
            expires_at: string;
            user: { id: string; email: string; full_name: string; role_label: string | null };
            account: {
                id: string;
                name: string;
                slug: string;
                software_name: string;
                modules: string[];
                logo_url: string | null;
                accent_color: string;
            };
        }>({ action: 'verify_otp', slug, email, code, full_name: fullName });
    },

    async logout(sessionToken: string) {
        return callPortalEdge({ action: 'logout', session_token: sessionToken });
    },

    async listRequests(sessionToken: string) {
        return callPortalEdge<{
            user: { id: string; email: string; full_name: string; role_label: string | null };
            account: {
                id: string;
                name: string;
                slug: string;
                software_name: string;
                modules: string[];
                logo_url: string | null;
                accent_color: string;
                last_reordered_by_name?: string | null;
                last_reordered_at?: string | null;
                survey_requested_at?: string | null;
            };
            teammates: Array<{ id: string; full_name: string; email: string; role_label: string | null }>;
            my_upvoted_request_ids?: string[];
            last_survey_at?: string | null;
            requests: ClientRequestItem[];
        }>({ action: 'list_requests', session_token: sessionToken });
    },

    async getRequestDetail(sessionToken: string, requestId: string) {
        return callPortalEdge<{
            request: ClientRequestItem;
            comments: ClientRequestComment[];
        }>({ action: 'get_request_detail', session_token: sessionToken, request_id: requestId });
    },

    async uploadFile(sessionToken: string, file: File, uploadedBy?: string): Promise<ClientRequestAttachment> {
        const validationErr = validateUploadFile(file);
        if (validationErr) throw new Error(validationErr);

        const { path, signedUrl } = await callPortalEdge<{
            path: string;
            signedUrl: string;
            token: string;
        }>({
            action: 'create_upload_url',
            session_token: sessionToken,
            file_name: file.name,
            file_type: file.type || 'application/octet-stream',
            file_size: file.size,
        });

        const putRes = await fetch(signedUrl, {
            method: 'PUT',
            headers: { 'Content-Type': file.type || 'application/octet-stream' },
            body: file,
        });
        if (!putRes.ok) {
            throw new Error(`No se pudo subir "${file.name}" (${putRes.status})`);
        }

        // Local preview URL while unsaved; backend generates signed URL upon read
        const localPreviewUrl = file.type.startsWith('image/') ? URL.createObjectURL(file) : null;

        return {
            path,
            name: file.name,
            mime_type: file.type || 'application/octet-stream',
            size: file.size,
            uploaded_at: new Date().toISOString(),
            uploaded_by: uploadedBy,
            signed_url: localPreviewUrl,
        };
    },

    async createRequest(
        sessionToken: string,
        payload: {
            request_type: ClientRequestType;
            title: string;
            description: string;
            module_name?: string | null;
            urgency?: ClientRequestUrgency;
            attachments?: ClientRequestAttachment[];
        }
    ) {
        const cleanAtts = (payload.attachments || []).map(({ signed_url: _u, ...rest }) => rest);
        return callPortalEdge<{ request: ClientRequestItem }>({
            action: 'create_request',
            session_token: sessionToken,
            ...payload,
            attachments: cleanAtts,
        });
    },

    async reorderQueue(sessionToken: string, orderedIds: string[]) {
        return callPortalEdge<{
            success: boolean;
            ranks: Array<{ id: string; rank: number }>;
            last_reordered_by_name?: string | null;
            last_reordered_at?: string | null;
        }>({
            action: 'reorder_queue',
            session_token: sessionToken,
            ordered_ids: orderedIds,
        });
    },

    async toggleUpvote(sessionToken: string, requestId: string) {
        return callPortalEdge<{ upvoted: boolean; upvote_count: number }>({
            action: 'toggle_upvote',
            session_token: sessionToken,
            request_id: requestId,
        });
    },

    async updateQueuedRequest(
        sessionToken: string,
        requestId: string,
        payload: {
            request_type?: ClientRequestType;
            title?: string;
            description?: string;
            module_name?: string | null;
            urgency?: ClientRequestUrgency;
            attachments?: ClientRequestAttachment[];
        }
    ) {
        const body: Record<string, any> = {
            action: 'update_queued_request',
            session_token: sessionToken,
            request_id: requestId,
        };
        if (payload.request_type !== undefined) body.request_type = payload.request_type;
        if (payload.title !== undefined) body.title = payload.title;
        if (payload.description !== undefined) body.description = payload.description;
        if (payload.module_name !== undefined) body.module_name = payload.module_name;
        if (payload.urgency !== undefined) body.urgency = payload.urgency;
        if (payload.attachments !== undefined) {
            body.attachments = payload.attachments.map(({ signed_url: _u, ...rest }) => rest);
        }
        return callPortalEdge<{
            request: ClientRequestItem;
            comment: ClientRequestComment | null;
            unchanged?: boolean;
        }>(body);
    },

    async addComment(
        sessionToken: string,
        requestId: string,
        body: string,
        attachments: ClientRequestAttachment[] = []
    ) {
        const cleanAtts = attachments.map(({ signed_url: _u, ...rest }) => rest);
        return callPortalEdge<{ comment: ClientRequestComment; status: ClientRequestStatus }>({
            action: 'add_comment',
            session_token: sessionToken,
            request_id: requestId,
            body,
            attachments: cleanAtts,
        });
    },

    async submitReviewDecision(
        sessionToken: string,
        requestId: string,
        decision: 'approve' | 'request_changes',
        note?: string,
        csat?: { rating?: number; tags?: string[]; comment?: string }
    ) {
        return callPortalEdge<{
            success: boolean;
            status: ClientRequestStatus;
            csat_rating?: number | null;
        }>({
            action: 'client_review_decision',
            session_token: sessionToken,
            request_id: requestId,
            decision,
            note,
            ...(csat?.rating
                ? {
                      csat_rating: csat.rating,
                      csat_tags: csat.tags || [],
                      csat_comment: csat.comment || null,
                  }
                : {}),
        });
    },

    async submitDeliveryCsat(
        sessionToken: string,
        requestId: string,
        payload: { rating: number; tags?: string[]; comment?: string }
    ) {
        return callPortalEdge<{
            success: boolean;
            csat_rating: number;
            csat_tags: string[];
            csat_comment: string | null;
            csat_rated_by: string;
            csat_rated_at: string;
        }>({
            action: 'submit_delivery_csat',
            session_token: sessionToken,
            request_id: requestId,
            rating: payload.rating,
            tags: payload.tags || [],
            comment: payload.comment || null,
        });
    },

    async submitExecutiveSurvey(
        sessionToken: string,
        payload: {
            score_speed: number;
            score_quality: number;
            score_communication: number;
            score_portal_ux: number;
            nps_score: number;
            comment?: string;
        }
    ) {
        return callPortalEdge<{ success: boolean; survey: ClientPortalSurvey }>({
            action: 'submit_executive_survey',
            session_token: sessionToken,
            ...payload,
        });
    },
};

// ─── INTERNAL CRM STAFF SERVICE ───────────────────────────────────────────────

export const clientRequestsAdminService = {
    async listPortalAccounts(companyId: string): Promise<ClientPortalAccount[]> {
        const { data, error } = await supabase
            .from('client_portal_accounts')
            .select('*')
            .eq('company_id', companyId)
            .order('name', { ascending: true });
        if (error) throw error;
        return (data || []) as unknown as ClientPortalAccount[];
    },

    async createPortalAccount(payload: {
        company_id: string;
        name: string;
        slug: string;
        software_name: string;
        modules: string[];
        allowed_domains: string[];
        accent_color?: string;
    }): Promise<ClientPortalAccount> {
        const { data: { user } } = await supabase.auth.getUser();
        const { data, error } = await supabase
            .from('client_portal_accounts')
            .insert({
                ...payload,
                created_by: user?.id || null,
            })
            .select('*')
            .single();
        if (error) throw error;
        return data as unknown as ClientPortalAccount;
    },

    async updatePortalAccount(
        id: string,
        updates: Partial<Pick<ClientPortalAccount, 'name' | 'slug' | 'software_name' | 'modules' | 'allowed_domains' | 'is_active' | 'accent_color'>>
    ): Promise<ClientPortalAccount> {
        const { data, error } = await supabase
            .from('client_portal_accounts')
            .update(updates)
            .eq('id', id)
            .select('*')
            .single();
        if (error) throw error;
        return data as unknown as ClientPortalAccount;
    },

    async listPortalUsers(companyId: string, portalAccountId?: string): Promise<ClientPortalUser[]> {
        let q = supabase
            .from('client_portal_users')
            .select('*')
            .eq('company_id', companyId)
            .order('full_name', { ascending: true });
        if (portalAccountId) q = q.eq('portal_account_id', portalAccountId);
        const { data, error } = await q;
        if (error) throw error;
        return (data || []) as unknown as ClientPortalUser[];
    },

    async addPortalUser(payload: {
        company_id: string;
        portal_account_id: string;
        email: string;
        full_name: string;
        phone?: string | null;
        role_label?: string | null;
    }): Promise<ClientPortalUser> {
        const { data, error } = await supabase
            .from('client_portal_users')
            .insert({
                ...payload,
                email: payload.email.trim().toLowerCase(),
                full_name: payload.full_name.trim(),
            })
            .select('*')
            .single();
        if (error) throw error;
        return data as unknown as ClientPortalUser;
    },

    async togglePortalUser(id: string, isActive: boolean) {
        const { error } = await supabase
            .from('client_portal_users')
            .update({ is_active: isActive })
            .eq('id', id);
        if (error) throw error;
    },

    async deletePortalUser(id: string) {
        const { error } = await supabase
            .from('client_portal_users')
            .delete()
            .eq('id', id);
        if (error) throw error;
    },

    async listRequests(companyId: string): Promise<ClientRequestItem[]> {
        const [
            { data: activeRows, error: activeErr },
            { data: completedRows, error: compErr },
            { data: profiles },
            { data: portalAccounts },
        ] = await Promise.all([
            supabase
                .from('client_requests')
                .select('*')
                .eq('company_id', companyId)
                .neq('status', 'completed')
                .order('client_priority_rank', { ascending: true })
                .order('created_at', { ascending: false })
                .limit(400),
            supabase
                .from('client_requests')
                .select('*')
                .eq('company_id', companyId)
                .eq('status', 'completed')
                .order('completed_at', { ascending: false })
                .limit(200),
            supabase
                .from('profiles')
                .select('id, full_name, avatar_url')
                .eq('company_id', companyId),
            supabase
                .from('client_portal_accounts')
                .select('id, name, slug, software_name')
                .eq('company_id', companyId),
        ]);
        if (activeErr) throw activeErr;
        if (compErr) throw compErr;
        const pMap = new Map<string, any>();
        (profiles || []).forEach(p => pMap.set(p.id, p));
        const accMap = new Map<string, any>();
        (portalAccounts || []).forEach(a => accMap.set(a.id, a));
        return [...(activeRows || []), ...(completedRows || [])].map((r: any) => ({
            ...r,
            portal_account: r.portal_account_id ? accMap.get(r.portal_account_id) || null : null,
            assigned_profile: r.assigned_to ? pMap.get(r.assigned_to) || null : null,
        })) as ClientRequestItem[];
    },

    async getComments(requestId: string): Promise<ClientRequestComment[]> {
        const { data, error } = await supabase
            .from('client_request_comments')
            .select('*')
            .eq('request_id', requestId)
            .order('created_at', { ascending: true });
        if (error) throw error;
        const rows = (data || []) as unknown as ClientRequestComment[];
        const withPaths = rows.flatMap(r => r.attachments || []);
        if (withPaths.length === 0) return rows;

        try {
            const { attachments: signedAll } = await callPortalEdge<{ attachments: ClientRequestAttachment[] }>(
                { action: 'sign_staff_attachments', attachments: withPaths },
                true
            );
            const urlMap = new Map<string, string | null>();
            (signedAll || []).forEach(a => urlMap.set(a.path, a.signed_url || null));
            return rows.map(r => ({
                ...r,
                attachments: (r.attachments || []).map(a => ({ ...a, signed_url: urlMap.get(a.path) || null })),
            }));
        } catch {
            return rows;
        }
    },

    async signAttachments(attachments: ClientRequestAttachment[]): Promise<ClientRequestAttachment[]> {
        if (!attachments || attachments.length === 0) return [];
        const { attachments: signed } = await callPortalEdge<{ attachments: ClientRequestAttachment[] }>(
            { action: 'sign_staff_attachments', attachments },
            true
        );
        return signed || attachments;
    },

    async updateRequest(
        id: string,
        updates: Partial<Pick<ClientRequestItem, 'status' | 'due_date' | 'assigned_to' | 'urgency' | 'internal_notes' | 'completed_at'>>
    ): Promise<ClientRequestItem> {
        const finalUpdates: any = { ...updates };
        if (updates.status === 'completed' && !updates.completed_at) {
            finalUpdates.completed_at = new Date().toISOString();
        } else if (updates.status && updates.status !== 'completed') {
            finalUpdates.completed_at = null;
        }
        const { data, error } = await supabase
            .from('client_requests')
            .update(finalUpdates)
            .eq('id', id)
            .select('*')
            .single();
        if (error) throw error;
        let portalAccount: any = null;
        if (data?.portal_account_id) {
            const { data: acc } = await supabase
                .from('client_portal_accounts')
                .select('id, name, slug, software_name')
                .eq('id', data.portal_account_id)
                .maybeSingle();
            portalAccount = acc || null;
        }
        return {
            ...(data as any),
            portal_account: portalAccount,
        } as ClientRequestItem;
    },

    async addStaffComment(payload: {
        company_id: string;
        request_id: string;
        author_name: string;
        author_email?: string | null;
        body: string;
        is_internal: boolean;
        attachments?: ClientRequestAttachment[];
    }): Promise<ClientRequestComment> {
        const { data: { user } } = await supabase.auth.getUser();
        const cleanAtts = (payload.attachments || []).map(({ signed_url: _u, ...rest }) => rest);
        const { data, error } = await supabase
            .from('client_request_comments')
            .insert({
                company_id: payload.company_id,
                request_id: payload.request_id,
                author_type: 'staff',
                author_name: payload.author_name,
                author_email: payload.author_email || null,
                staff_user_id: user?.id || null,
                is_internal: payload.is_internal,
                body: payload.body.trim() || '(Adjunto enviado)',
                attachments: cleanAtts,
            })
            .select('*')
            .single();
        if (error) throw error;
        return data as unknown as ClientRequestComment;
    },

    async uploadStaffFile(portalAccountId: string, file: File, uploadedBy?: string): Promise<ClientRequestAttachment> {
        const validationErr = validateUploadFile(file);
        if (validationErr) throw new Error(validationErr);

        const { path, signedUrl } = await callPortalEdge<{
            path: string;
            signedUrl: string;
            token: string;
        }>(
            {
                action: 'create_staff_upload_url',
                portal_account_id: portalAccountId,
                file_name: file.name,
                file_type: file.type || 'application/octet-stream',
                file_size: file.size,
            },
            true
        );

        const putRes = await fetch(signedUrl, {
            method: 'PUT',
            headers: { 'Content-Type': file.type || 'application/octet-stream' },
            body: file,
        });
        if (!putRes.ok) throw new Error(`No se pudo subir "${file.name}"`);

        const localPreviewUrl = file.type.startsWith('image/') ? URL.createObjectURL(file) : null;
        return {
            path,
            name: file.name,
            mime_type: file.type || 'application/octet-stream',
            size: file.size,
            uploaded_at: new Date().toISOString(),
            uploaded_by: uploadedBy,
            signed_url: localPreviewUrl,
        };
    },

    async notifyClientStatusChange(params: {
        requestId?: string;
        ticketId?: string;
        notifyAllCompanyUsers?: boolean;
        customMessage?: string;
    }) {
        return callPortalEdge<{
            sent: boolean;
            recipients: string[];
            email_id: string | null;
            error: string | null;
            skipped?: boolean;
        }>(
            {
                action: 'notify_status_change',
                request_id: params.requestId || undefined,
                ticket_id: params.ticketId || undefined,
                notify_all_company_users: Boolean(params.notifyAllCompanyUsers),
                custom_message: params.customMessage || null,
            },
            true
        );
    },

    async getLinkedRequestForTicket(ticketId: string): Promise<(ClientRequestItem & { account?: { id: string; name: string; slug: string; software_name: string } | null }) | null> {
        try {
            const res = await callPortalEdge<{ request: any }>(
                { action: 'get_linked_request_for_ticket', ticket_id: ticketId },
                true
            );
            return res?.request || null;
        } catch {
            return null;
        }
    },

    async listSurveys(companyId: string): Promise<ClientPortalSurvey[]> {
        const { data, error } = await supabase
            .from('client_portal_surveys')
            .select('*')
            .eq('company_id', companyId)
            .order('created_at', { ascending: false })
            .limit(100);
        if (error) throw error;
        return (data || []) as unknown as ClientPortalSurvey[];
    },

    async requestClientSurvey(portalAccountId: string): Promise<string> {
        const nowIso = new Date().toISOString();
        const { error } = await supabase
            .from('client_portal_accounts')
            .update({ survey_requested_at: nowIso })
            .eq('id', portalAccountId);
        if (error) throw error;
        return nowIso;
    },

    async mergeDuplicateRequest(duplicateId: string, primaryId: string): Promise<{
        primary_id: string;
        primary_code: string;
        duplicate_id: string;
        duplicate_code: string;
        moved_comments: number;
        moved_upvotes: number;
        primary_upvote_count: number;
    }> {
        const { data, error } = await supabase.rpc('merge_duplicate_client_request', {
            p_duplicate_id: duplicateId,
            p_primary_id: primaryId,
        });
        if (error) throw error;
        return data as any;
    },
};
