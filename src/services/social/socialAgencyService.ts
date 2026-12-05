import { supabase } from '../supabase';

export interface SocialAgencyAccessRow {
    id: string;
    company_id: string;
    user_id: string;
    enabled: boolean;
    can_planning: boolean;
    can_publish: boolean;
    can_meta_ads: boolean;
    publish_requires_approval: boolean;
    allowed_account_ids: string[];
    allowed_page_ids: string[];
    campaign_scope: 'own_and_assigned' | 'all_account';
    assigned_campaign_ids: string[];
    max_daily_budget_usd: number | null;
    notes: string | null;
    updated_by: string | null;
    created_at: string;
    updated_at: string;
}

export interface UpsertSocialAgencyAccessInput {
    company_id: string;
    user_id: string;
    enabled: boolean;
    can_planning: boolean;
    can_publish: boolean;
    can_meta_ads: boolean;
    publish_requires_approval: boolean;
    allowed_account_ids: string[];
    allowed_page_ids: string[];
    campaign_scope: 'own_and_assigned' | 'all_account';
    assigned_campaign_ids: string[];
    max_daily_budget_usd: number | null;
    notes?: string | null;
    updated_by?: string | null;
}

export interface CompanyCollaboratorOption {
    id: string;
    email: string;
    full_name: string | null;
    role: string;
    is_active: boolean;
}

export const socialAgencyService = {
    async getMyAgencyAccess(companyId: string, userId: string): Promise<SocialAgencyAccessRow | null> {
        if (!companyId || !userId) return null;
        try {
            const { data, error } = await supabase
                .from('social_agency_access')
                .select('*')
                .eq('company_id', companyId)
                .eq('user_id', userId)
                .eq('enabled', true)
                .maybeSingle();

            if (error || !data) return null;
            return data as SocialAgencyAccessRow;
        } catch {
            return null;
        }
    },

    async listCompanyAgencyAccess(companyId: string): Promise<SocialAgencyAccessRow[]> {
        if (!companyId) return [];
        const { data, error } = await supabase
            .from('social_agency_access')
            .select('*')
            .eq('company_id', companyId)
            .order('updated_at', { ascending: false });

        if (error) throw error;
        return (data || []) as SocialAgencyAccessRow[];
    },

    async listCompanyCollaborators(companyId: string): Promise<CompanyCollaboratorOption[]> {
        if (!companyId) return [];
        const { data, error } = await supabase
            .from('profiles')
            .select('id, email, full_name, role, is_active')
            .eq('company_id', companyId)
            .neq('role', 'super_admin')
            .order('full_name', { ascending: true });

        if (error) throw error;
        return (data || [])
            .filter((p: any) => p.role !== 'company_admin' && p.is_active !== false)
            .map((p: any) => ({
                id: String(p.id),
                email: String(p.email || ''),
                full_name: p.full_name ? String(p.full_name) : null,
                role: String(p.role || 'collaborator'),
                is_active: p.is_active !== false,
            }));
    },

    async upsertAgencyAccess(input: UpsertSocialAgencyAccessInput): Promise<SocialAgencyAccessRow> {
        const cleanCap =
            input.max_daily_budget_usd !== null &&
            Number.isFinite(Number(input.max_daily_budget_usd)) &&
            Number(input.max_daily_budget_usd) >= 2
                ? Number(Number(input.max_daily_budget_usd).toFixed(2))
                : null;

        const payload = {
            company_id: input.company_id,
            user_id: input.user_id,
            enabled: Boolean(input.enabled),
            can_planning: Boolean(input.can_planning),
            can_publish: Boolean(input.can_publish),
            can_meta_ads: Boolean(input.can_meta_ads),
            publish_requires_approval: Boolean(input.publish_requires_approval),
            allowed_account_ids: [...new Set((input.allowed_account_ids || []).filter(Boolean))],
            allowed_page_ids: [...new Set((input.allowed_page_ids || []).filter(Boolean))],
            campaign_scope: input.campaign_scope === 'all_account' ? 'all_account' : 'own_and_assigned',
            assigned_campaign_ids: [...new Set((input.assigned_campaign_ids || []).filter(Boolean))],
            max_daily_budget_usd: cleanCap,
            notes: input.notes?.trim() || null,
            updated_by: input.updated_by || null,
            updated_at: new Date().toISOString(),
        };

        const { data, error } = await supabase
            .from('social_agency_access')
            .upsert(payload, { onConflict: 'company_id,user_id' })
            .select('*')
            .single();

        if (error) throw error;
        return data as SocialAgencyAccessRow;
    },

    async removeAgencyAccess(companyId: string, userId: string): Promise<void> {
        const { error } = await supabase
            .from('social_agency_access')
            .delete()
            .eq('company_id', companyId)
            .eq('user_id', userId);
        if (error) throw error;
    },
};

/**
 * Pure helper: computes allowed routes and default landing route for a scoped
 * Agency user (Flyer Studio, Cuentas Conectadas, and private CRM routes are
 * strictly excluded).
 */
export function resolveAgencyNavigationPolicy(access: SocialAgencyAccessRow | null | undefined): {
    isAgencyScoped: boolean;
    defaultPath: string;
    allowedPaths: string[];
    canPlanning: boolean;
    canPublish: boolean;
    canMetaAds: boolean;
    publishRequiresApproval: boolean;
    allowedAccountIds: string[];
    allowedPageIds: string[];
    maxDailyBudgetUsd: number | null;
} {
    if (!access || !access.enabled) {
        return {
            isAgencyScoped: false,
            defaultPath: '/',
            allowedPaths: [],
            canPlanning: false,
            canPublish: false,
            canMetaAds: false,
            publishRequiresApproval: false,
            allowedAccountIds: [],
            allowedPageIds: [],
            maxDailyBudgetUsd: null,
        };
    }

    const allowedPaths: string[] = ['/profile'];
    if (access.can_planning || access.can_meta_ads) {
        allowedPaths.push('/marketing/planning');
    }
    if (access.can_publish) {
        allowedPaths.push('/marketing/social');
    }

    const defaultPath = access.can_planning
        ? '/marketing/planning'
        : access.can_meta_ads
          ? '/marketing/planning?tab=analytics'
          : access.can_publish
            ? '/marketing/social'
            : '/profile';

    return {
        isAgencyScoped: true,
        defaultPath,
        allowedPaths,
        canPlanning: Boolean(access.can_planning),
        canPublish: Boolean(access.can_publish),
        canMetaAds: Boolean(access.can_meta_ads),
        publishRequiresApproval: Boolean(access.publish_requires_approval),
        allowedAccountIds: Array.isArray(access.allowed_account_ids) ? access.allowed_account_ids.map(String) : [],
        allowedPageIds: Array.isArray(access.allowed_page_ids) ? access.allowed_page_ids.map(String) : [],
        maxDailyBudgetUsd:
            access.max_daily_budget_usd !== null && Number(access.max_daily_budget_usd) >= 2
                ? Number(access.max_daily_budget_usd)
                : null,
    };
}

export function isPathAllowedForAgency(
    pathname: string,
    access: SocialAgencyAccessRow | null | undefined,
): boolean {
    const policy = resolveAgencyNavigationPolicy(access);
    if (!policy.isAgencyScoped) return true;
    const cleanPath = String(pathname || '').replace(/\/+$/, '') || '/';
    return policy.allowedPaths.includes(cleanPath);
}

export function filterAccountsForAgency<
    T extends { id?: string | null; account_id?: string | null; platform?: string | null; metadata?: any },
>(accounts: T[], access: SocialAgencyAccessRow | null | undefined): T[] {
    if (!access || !access.enabled) return accounts;
    const allowedAcc = new Set((access.allowed_account_ids || []).map(String));
    const allowedPages = new Set((access.allowed_page_ids || []).map(String));
    return accounts.filter((acc) => {
        if (acc.platform === 'meta_ads') {
            return Boolean(access.can_meta_ads);
        }
        const idStr = String(acc.id || '');
        const accIdStr = String(acc.account_id || '');
        const pageIdStr = String(acc.metadata?.page_id || '');
        return (
            (idStr && allowedAcc.has(idStr)) ||
            (accIdStr && allowedPages.has(accIdStr)) ||
            (pageIdStr && allowedPages.has(pageIdStr))
        );
    });
}
