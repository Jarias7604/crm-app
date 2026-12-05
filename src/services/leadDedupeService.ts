import { supabase } from './supabase';
import type {
    BlindGlobalSearchMatch,
    DuplicatePolicy,
    GlobalDuplicateMatch,
} from '../utils/leadDedupe';

export interface TransferRequestResult {
    success: boolean;
    notified_count: number;
    lead_id: string;
    lead_name: string;
    owner_name: string;
}

export interface MergeLeadsResult {
    success: boolean;
    winner_id: string;
    deleted_id: string;
    winner_name: string;
    duplicate_name: string;
    final_assigned_to?: string | null;
    next_followup_date?: string | null;
    moved_records_count: number;
    reassigned_followups_count?: number;
    tables_updated: string[];
}

export const leadDedupeService = {
    async checkDuplicatesGlobal(params: {
        companyId?: string | null;
        phone?: string | null;
        email?: string | null;
        name?: string | null;
        companyName?: string | null;
        excludeLeadId?: string | null;
    }): Promise<{ matches: GlobalDuplicateMatch[]; policy: DuplicatePolicy }> {
        const { data, error } = await supabase.rpc('check_lead_duplicates_global', {
            p_company_id: params.companyId || null,
            p_phone: params.phone || null,
            p_email: params.email || null,
            p_name: params.name || null,
            p_company_name: params.companyName || null,
            p_exclude_lead_id: params.excludeLeadId || null,
        });

        if (error) throw error;
        const rows = (Array.isArray(data) ? data : []) as GlobalDuplicateMatch[];
        const policy: DuplicatePolicy =
            rows[0]?.duplicate_policy === 'warn_only' ? 'warn_only' : 'block_exact';
        return { matches: rows, policy };
    },

    async searchBlindGlobal(
        companyId: string | null | undefined,
        query: string
    ): Promise<BlindGlobalSearchMatch[]> {
        const clean = query.trim();
        if (clean.length < 3) return [];

        const { data, error } = await supabase.rpc('search_leads_blind_global', {
            p_company_id: companyId || null,
            p_query: clean,
        });

        if (error) throw error;
        return (Array.isArray(data) ? data : []) as BlindGlobalSearchMatch[];
    },

    async requestLeadTransfer(
        leadId: string,
        note = ''
    ): Promise<TransferRequestResult> {
        const { data, error } = await supabase.rpc('request_lead_transfer', {
            p_lead_id: leadId,
            p_note: note,
        });

        if (error) throw error;
        return data as TransferRequestResult;
    },

    async mergeDuplicateLeads(
        winnerId: string,
        duplicateId: string,
        fieldOverrides: Record<string, any> = {}
    ): Promise<MergeLeadsResult> {
        const { data, error } = await supabase.rpc('merge_duplicate_leads', {
            p_winner_id: winnerId,
            p_duplicate_id: duplicateId,
            p_field_overrides: fieldOverrides,
        });

        if (error) throw error;
        return data as MergeLeadsResult;
    },

    async getCompanyDuplicatePolicy(companyId: string): Promise<DuplicatePolicy> {
        if (!companyId) return 'block_exact';
        const { data, error } = await supabase
            .from('companies')
            .select('duplicate_policy')
            .eq('id', companyId)
            .maybeSingle();

        if (error) return 'block_exact';
        return data?.duplicate_policy === 'warn_only' ? 'warn_only' : 'block_exact';
    },

    async updateCompanyDuplicatePolicy(
        companyId: string,
        policy: DuplicatePolicy
    ): Promise<DuplicatePolicy> {
        const { data, error } = await supabase.rpc('update_company_duplicate_policy', {
            p_company_id: companyId,
            p_policy: policy,
        });

        if (error) throw error;
        return data?.duplicate_policy === 'warn_only' ? 'warn_only' : 'block_exact';
    },
};
