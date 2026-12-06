import { supabase } from './supabase';
import {
    DEFAULT_ASSISTANT_NAME,
    DEFAULT_ASSISTANT_ROLE_TITLE,
    DEFAULT_BUSINESS_HOURS,
    DEFAULT_FIRST_TOUCH_TEMPLATE,
    DEFAULT_FOLLOWUP_DELAYS_HOURS,
    DEFAULT_FOLLOWUP_PROMPT,
    DEFAULT_HANDOFF_AFTER_HOURS_REPLY,
    DEFAULT_HANDOFF_BUSINESS_REPLY,
    DEFAULT_HANDOFF_KEYWORDS,
    DEFAULT_PAIN_PLAYBOOKS,
    DEFAULT_QUALIFIER_SYSTEM_PROMPT,
    DEFAULT_TZ,
    isGoogleSheetsLead,
    normalizeFollowupDelays,
    type LeadQualifierConfig,
    type LeadQualifierSession,
    type RoutingRuleLike,
} from '../utils/leadQualifierDefaults';

export interface PendingSheetLead {
    id: string;
    name: string;
    company_name?: string | null;
    phone?: string | null;
    status?: string | null;
    priority?: string | null;
    source?: string | null;
    created_at: string;
    interested_product_id?: string | null;
    raw_meta_payload?: Record<string, any> | null;
}

export interface LeadDemoRoutingRule extends RoutingRuleLike {
    company_id: string;
    created_at?: string;
    updated_at?: string;
}

export interface TeamMemberOption {
    id: string;
    full_name: string | null;
    email: string;
    phone: string | null;
    role: string;
}

export interface ProductOption {
    id: string;
    name: string;
}

export function buildDefaultQualifierConfig(companyId: string): LeadQualifierConfig {
    return {
        company_id: companyId,
        is_enabled: false,
        mode: 'draft',
        response_24_7: true,
        allowed_sources: ['facebook_ads', 'google_sheets'],
        max_ai_turns: 6,
        timezone: DEFAULT_TZ,
        business_hours: { ...DEFAULT_BUSINESS_HOURS },
        assistant_name: DEFAULT_ASSISTANT_NAME,
        assistant_role_title: DEFAULT_ASSISTANT_ROLE_TITLE,
        system_prompt: DEFAULT_QUALIFIER_SYSTEM_PROMPT,
        first_touch_template: DEFAULT_FIRST_TOUCH_TEMPLATE,
        handoff_reply_business_hours: DEFAULT_HANDOFF_BUSINESS_REPLY,
        handoff_reply_after_hours: DEFAULT_HANDOFF_AFTER_HOURS_REPLY,
        handoff_keywords: [...DEFAULT_HANDOFF_KEYWORDS],
        pain_playbooks: DEFAULT_PAIN_PLAYBOOKS.map((p) => ({ ...p, keywords: [...p.keywords] })),
        demo_duration_minutes: 30,
        demo_buffer_minutes: 15,
        notify_on_urgent_intake: false,
        notify_on_handoff: true,
        notify_on_demo_booked: true,
        notify_advisors_24_7: true,
        notify_admins_on_all_handoffs: false,
        notify_channels: { whatsapp: true, crm_alert: true, email: false },
        sla_escalation_minutes: 15,
        sla_backup_user_id: null,
        crm_base_url: typeof window !== 'undefined' ? window.location.origin : 'https://ariascrm.com',
        sync_google_calendar_busy: true,
        ignore_unaccepted_calendar_invites: true,
        ai_monthly_budget_usd: 20,
        followup_enabled: false,
        followup_only_business_hours: true,
        followup_max_attempts: 3,
        followup_delays_hours: [...DEFAULT_FOLLOWUP_DELAYS_HOURS],
        followup_prompt: DEFAULT_FOLLOWUP_PROMPT,
        followup_escalate_on_exhausted: true,
        followup_enforce_budget: true,
    };
}

function hydrateConfig(companyId: string, row: any): LeadQualifierConfig {
    const base = buildDefaultQualifierConfig(companyId);
    if (!row) return base;
    const maxAttempts = Math.max(1, Math.min(6, Number(row.followup_max_attempts) || base.followup_max_attempts));
    return {
        id: row.id,
        company_id: row.company_id || companyId,
        is_enabled: Boolean(row.is_enabled),
        mode: row.mode === 'auto' ? 'auto' : 'draft',
        response_24_7: typeof row.response_24_7 === 'boolean' ? row.response_24_7 : base.response_24_7,
        allowed_sources:
            Array.isArray(row.allowed_sources) && row.allowed_sources.length > 0
                ? row.allowed_sources
                : base.allowed_sources,
        max_ai_turns: Number(row.max_ai_turns) || base.max_ai_turns,
        timezone: String(row.timezone || base.timezone),
        business_hours: {
            ...base.business_hours,
            ...(row.business_hours && typeof row.business_hours === 'object' ? row.business_hours : {}),
        },
        assistant_name: String(row.assistant_name || '').trim().slice(0, 40) || base.assistant_name,
        assistant_role_title:
            String(row.assistant_role_title || '').trim().slice(0, 80) || base.assistant_role_title,
        system_prompt: String(row.system_prompt || '').trim() || base.system_prompt,
        first_touch_template: String(row.first_touch_template || '').trim() || base.first_touch_template,
        handoff_reply_business_hours:
            String(row.handoff_reply_business_hours || '').trim() || base.handoff_reply_business_hours,
        handoff_reply_after_hours:
            String(row.handoff_reply_after_hours || '').trim() || base.handoff_reply_after_hours,
        handoff_keywords:
            Array.isArray(row.handoff_keywords) && row.handoff_keywords.length > 0
                ? row.handoff_keywords
                : base.handoff_keywords,
        pain_playbooks:
            Array.isArray(row.pain_playbooks) && row.pain_playbooks.length > 0
                ? row.pain_playbooks
                : base.pain_playbooks,
        demo_duration_minutes: Number(row.demo_duration_minutes) || base.demo_duration_minutes,
        demo_buffer_minutes: Number(row.demo_buffer_minutes ?? base.demo_buffer_minutes),
        notify_on_urgent_intake: Boolean(row.notify_on_urgent_intake),
        notify_on_handoff:
            typeof row.notify_on_handoff === 'boolean' ? row.notify_on_handoff : base.notify_on_handoff,
        notify_on_demo_booked:
            typeof row.notify_on_demo_booked === 'boolean' ? row.notify_on_demo_booked : base.notify_on_demo_booked,
        notify_advisors_24_7:
            typeof row.notify_advisors_24_7 === 'boolean' ? row.notify_advisors_24_7 : base.notify_advisors_24_7,
        notify_admins_on_all_handoffs: Boolean(row.notify_admins_on_all_handoffs ?? false),
        notify_channels: {
            ...base.notify_channels,
            ...(row.notify_channels && typeof row.notify_channels === 'object' ? row.notify_channels : {}),
        },
        sla_escalation_minutes: Number(row.sla_escalation_minutes) || base.sla_escalation_minutes,
        sla_backup_user_id: row.sla_backup_user_id || null,
        crm_base_url: String(row.crm_base_url || base.crm_base_url),
        sync_google_calendar_busy:
            typeof row.sync_google_calendar_busy === 'boolean'
                ? row.sync_google_calendar_busy
                : base.sync_google_calendar_busy,
        ignore_unaccepted_calendar_invites:
            typeof row.ignore_unaccepted_calendar_invites === 'boolean'
                ? row.ignore_unaccepted_calendar_invites
                : base.ignore_unaccepted_calendar_invites,
        ai_monthly_budget_usd:
            Number(row.ai_monthly_budget_usd) > 0 ? Number(row.ai_monthly_budget_usd) : base.ai_monthly_budget_usd,
        followup_enabled: Boolean(row.followup_enabled),
        followup_only_business_hours:
            typeof row.followup_only_business_hours === 'boolean'
                ? row.followup_only_business_hours
                : base.followup_only_business_hours,
        followup_max_attempts: maxAttempts,
        followup_delays_hours: normalizeFollowupDelays(row.followup_delays_hours, maxAttempts),
        followup_prompt: String(row.followup_prompt || '').trim() || base.followup_prompt,
        followup_escalate_on_exhausted:
            typeof row.followup_escalate_on_exhausted === 'boolean'
                ? row.followup_escalate_on_exhausted
                : base.followup_escalate_on_exhausted,
        followup_enforce_budget:
            typeof row.followup_enforce_budget === 'boolean'
                ? row.followup_enforce_budget
                : base.followup_enforce_budget,
    };
}

export const leadQualifierService = {
    async getConfig(companyId: string): Promise<LeadQualifierConfig> {
        const { data, error } = await supabase
            .from('lead_qualifier_configs')
            .select('*')
            .eq('company_id', companyId)
            .maybeSingle();

        if (error) {
            console.warn('[leadQualifierService] getConfig:', error.message);
            return buildDefaultQualifierConfig(companyId);
        }
        return hydrateConfig(companyId, data);
    },

    async saveConfig(
        companyId: string,
        userId: string | undefined,
        patch: Partial<LeadQualifierConfig>,
    ): Promise<LeadQualifierConfig> {
        const current = await this.getConfig(companyId);
        const merged = { ...current, ...patch, company_id: companyId };

        const dbRow = {
            company_id: companyId,
            is_enabled: merged.is_enabled,
            mode: merged.mode,
            response_24_7: merged.response_24_7,
            allowed_sources: merged.allowed_sources,
            max_ai_turns: merged.max_ai_turns,
            timezone: merged.timezone,
            business_hours: merged.business_hours,
            assistant_name: String(merged.assistant_name || DEFAULT_ASSISTANT_NAME).trim().slice(0, 40) || DEFAULT_ASSISTANT_NAME,
            assistant_role_title:
                String(merged.assistant_role_title || DEFAULT_ASSISTANT_ROLE_TITLE).trim().slice(0, 80) ||
                DEFAULT_ASSISTANT_ROLE_TITLE,
            system_prompt: merged.system_prompt,
            first_touch_template: merged.first_touch_template,
            handoff_reply_business_hours: merged.handoff_reply_business_hours,
            handoff_reply_after_hours: merged.handoff_reply_after_hours,
            handoff_keywords: merged.handoff_keywords,
            pain_playbooks: merged.pain_playbooks,
            demo_duration_minutes: merged.demo_duration_minutes,
            demo_buffer_minutes: merged.demo_buffer_minutes,
            notify_on_urgent_intake: merged.notify_on_urgent_intake,
            notify_on_handoff: merged.notify_on_handoff,
            notify_on_demo_booked: merged.notify_on_demo_booked,
            notify_advisors_24_7: merged.notify_advisors_24_7,
            notify_admins_on_all_handoffs: Boolean(merged.notify_admins_on_all_handoffs),
            notify_channels: merged.notify_channels,
            sla_escalation_minutes: merged.sla_escalation_minutes,
            sla_backup_user_id: merged.sla_backup_user_id || null,
            crm_base_url: merged.crm_base_url,
            sync_google_calendar_busy: merged.sync_google_calendar_busy,
            ignore_unaccepted_calendar_invites: merged.ignore_unaccepted_calendar_invites,
            ai_monthly_budget_usd: merged.ai_monthly_budget_usd,
            followup_enabled: merged.followup_enabled,
            followup_only_business_hours: merged.followup_only_business_hours,
            followup_max_attempts: Math.max(1, Math.min(6, Number(merged.followup_max_attempts) || 3)),
            followup_delays_hours: normalizeFollowupDelays(
                merged.followup_delays_hours,
                merged.followup_max_attempts,
            ),
            followup_prompt: merged.followup_prompt,
            followup_escalate_on_exhausted: merged.followup_escalate_on_exhausted,
            followup_enforce_budget: merged.followup_enforce_budget,
            updated_by: userId || null,
            updated_at: new Date().toISOString(),
        };

        const { data, error } = await supabase
            .from('lead_qualifier_configs')
            .upsert(dbRow, { onConflict: 'company_id' })
            .select('*')
            .single();

        if (error) throw error;
        return hydrateConfig(companyId, data);
    },

    async getRoutingRules(companyId: string): Promise<LeadDemoRoutingRule[]> {
        const { data, error } = await supabase
            .from('lead_demo_routing_rules')
            .select('*')
            .eq('company_id', companyId)
            .order('priority', { ascending: true });

        if (error) throw error;
        return (data || []) as LeadDemoRoutingRule[];
    },

    async upsertRoutingRule(
        companyId: string,
        rule: Partial<LeadDemoRoutingRule> & { name: string },
    ): Promise<LeadDemoRoutingRule> {
        let resolvedId = rule.id || undefined;
        const cleanName = rule.name.trim();
        const productId = rule.product_id || null;

        // Prevent creating duplicate routing rules for the exact same (company, product, name)
        if (!resolvedId) {
            let matchQ = supabase
                .from('lead_demo_routing_rules')
                .select('id')
                .eq('company_id', companyId)
                .eq('name', cleanName)
                .limit(1);
            matchQ = productId ? matchQ.eq('product_id', productId) : matchQ.is('product_id', null);
            const { data: existingMatch } = await matchQ.maybeSingle();
            if (existingMatch?.id) resolvedId = existingMatch.id;
        }

        const payload: Record<string, any> = {
            ...(resolvedId ? { id: resolvedId } : {}),
            company_id: companyId,
            name: cleanName,
            product_id: productId,
            strategy: rule.strategy === 'fixed' ? 'fixed' : 'round_robin',
            assignee_user_ids: rule.assignee_user_ids || [],
            notify_extra_user_ids: rule.notify_extra_user_ids || [],
            priority: Number(rule.priority ?? 10),
            is_active: rule.is_active !== false,
            updated_at: new Date().toISOString(),
        };

        const { data, error } = await supabase
            .from('lead_demo_routing_rules')
            .upsert(payload)
            .select('*')
            .single();

        if (error) throw error;
        return data as LeadDemoRoutingRule;
    },

    async deleteRoutingRule(ruleId: string): Promise<void> {
        const { error } = await supabase
            .from('lead_demo_routing_rules')
            .delete()
            .eq('id', ruleId);
        if (error) throw error;
    },

    async getSessions(companyId: string, limit = 80): Promise<LeadQualifierSession[]> {
        const { data, error } = await supabase
            .from('lead_qualifier_sessions')
            .select('*, leads(id, name, company_name, phone, status, interested_product_id)')
            .eq('company_id', companyId)
            .order('updated_at', { ascending: false })
            .limit(limit);

        if (error) throw error;
        return (data || []) as LeadQualifierSession[];
    },

    async getPendingSheetLeads(
        companyId: string,
        enrolledLeadIds: string[],
        limit = 120,
    ): Promise<PendingSheetLead[]> {
        const { data, error } = await supabase
            .from('leads')
            .select('id, name, company_name, phone, status, priority, source, created_at, interested_product_id, raw_meta_payload')
            .eq('company_id', companyId)
            .order('created_at', { ascending: false })
            .limit(limit);

        if (error) throw error;
        const enrolledSet = new Set(enrolledLeadIds || []);
        return ((data || []) as PendingSheetLead[]).filter(
            (row) => isGoogleSheetsLead(row) && !enrolledSet.has(row.id),
        );
    },

    async updateSessionStatus(
        sessionId: string,
        status: LeadQualifierSession['status'],
    ): Promise<void> {
        const { error } = await supabase
            .from('lead_qualifier_sessions')
            .update({ status, updated_at: new Date().toISOString() })
            .eq('id', sessionId);
        if (error) throw error;
    },

    async getTeamMembers(companyId: string): Promise<TeamMemberOption[]> {
        const { data, error } = await supabase
            .from('profiles')
            .select('id, full_name, email, phone, role')
            .eq('company_id', companyId)
            .eq('is_active', true)
            .order('full_name', { ascending: true });

        if (error) throw error;
        return (data || []) as TeamMemberOption[];
    },

    async getProducts(companyId: string): Promise<ProductOption[]> {
        const { data, error } = await supabase
            .from('lead_products')
            .select('id, name')
            .eq('company_id', companyId)
            .eq('is_active', true)
            .order('name', { ascending: true });

        if (error) return [];
        return (data || []) as ProductOption[];
    },

    async updateMemberPhone(userId: string, phone: string | null): Promise<string | null> {
        if (phone === null || phone.trim() === '') {
            const { error } = await supabase
                .from('profiles')
                .update({ phone: null })
                .eq('id', userId);
            if (error) throw error;
            return null;
        }
        const cleaned = phone.replace(/[^\d+]/g, '').trim();
        const digits = cleaned.replace(/\D/g, '');
        if (digits.length < 8) {
            throw new Error('Ingresa un número de WhatsApp válido con código de país (ej. +503 7000-0000)');
        }
        const normalized = cleaned.startsWith('+') ? cleaned : `+${digits}`;
        const { error } = await supabase
            .from('profiles')
            .update({ phone: normalized })
            .eq('id', userId);
        if (error) throw error;
        return normalized;
    },

    async invokeEngine<T = any>(body: Record<string, any>): Promise<T> {
        const { data, error } = await supabase.functions.invoke('lead-qualifier-engine', {
            body,
        });
        if (error) {
            let detailedMessage = '';
            try {
                const errJson = await (error as any).context?.json?.();
                detailedMessage = String(errJson?.error || errJson?.message || '').trim();
            } catch {
                // Ignore response body parse failures and fall back to generic error
            }
            throw new Error(detailedMessage || error.message || 'Error al invocar Calificador IA');
        }
        if (data && data.ok === false) {
            throw new Error(data.error || 'El motor Calificador IA reportó un error');
        }
        return data as T;
    },

    async approveAndSendDraft(companyId: string, leadId: string, messageText: string) {
        return this.invokeEngine({
            action: 'approve_and_send_draft',
            company_id: companyId,
            lead_id: leadId,
            message_text: messageText,
        });
    },

    async enrollBatchLeads(companyId: string, leadIds: string[]) {
        return this.invokeEngine<{
            ok: boolean;
            mode: 'draft' | 'auto';
            enrolled_count: number;
            skipped_count: number;
            results: any[];
        }>({
            action: 'enroll_batch_leads',
            company_id: companyId,
            lead_ids: leadIds,
        });
    },

    async simulateConversation(
        companyId: string,
        payload: {
            lead_name?: string;
            company_name?: string;
            pain_text?: string;
            volume_text?: string;
            urgency_text?: string;
            role_title?: string;
            product_label?: string;
            incoming_message?: string;
            simulated_iso?: string;
            history?: string[];
            offered_slots?: any[];
        },
    ) {
        return this.invokeEngine({
            action: 'simulate_conversation',
            company_id: companyId,
            ...payload,
        });
    },

    async checkSlaEscalations(companyId: string) {
        return this.invokeEngine({
            action: 'check_sla_escalations',
            company_id: companyId,
        });
    },

    async sendTestAdvisorAlert(companyId: string, advisorUserId: string) {
        return this.invokeEngine({
            action: 'send_test_advisor_alert',
            company_id: companyId,
            advisor_user_id: advisorUserId,
        });
    },

    async runSilentFollowups(companyId: string, dryRun = false) {
        return this.invokeEngine<{
            ok: boolean;
            dry_run: boolean;
            checked: number;
            due: number;
            sent: number;
            escalated: number;
            skipped: number;
            reasons?: Record<string, number>;
            preview?: Array<{ lead_id: string; lead_name: string; next_attempt: number; hours_silent: number }>;
        }>({
            action: 'run_silent_followups',
            company_id: companyId,
            dry_run: dryRun,
        });
    },

    async simulateFollowup(
        companyId: string,
        payload: {
            attempt_number: number;
            lead_name?: string;
            company_name?: string;
            pain_text?: string;
            last_ai_action?: string;
            followup_prompt_override?: string;
        },
    ) {
        return this.invokeEngine<{
            ok: boolean;
            simulation: {
                attempt_number: number;
                within_business_hours: boolean;
                will_send_now: boolean;
                reply: string;
                offers_slots: boolean;
                offered_slots: any[];
                summary: string;
                tokens: number;
                estimated_cost_usd: number;
            };
        }>({
            action: 'simulate_followup',
            company_id: companyId,
            ...payload,
        });
    },
};
