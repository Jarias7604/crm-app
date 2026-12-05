import { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useAuth } from '../auth/AuthProvider';
import {
    resolveAgencyNavigationPolicy,
    socialAgencyService,
    type SocialAgencyAccessRow,
} from '../services/social/socialAgencyService';

export function useSocialAgencyAccess() {
    const { profile, user } = useAuth();
    const companyId = profile?.company_id || '';
    const userId = profile?.id || user?.id || '';
    const isAdmin =
        profile?.role === 'super_admin' ||
        profile?.role === 'company_admin' ||
        Boolean(profile?.is_platform_owner);

    const query = useQuery<SocialAgencyAccessRow | null>({
        queryKey: ['social-agency-access-me', companyId, userId],
        enabled: Boolean(companyId && userId && !isAdmin),
        staleTime: 2 * 60 * 1000,
        gcTime: 10 * 60 * 1000,
        retry: 0,
        queryFn: () => socialAgencyService.getMyAgencyAccess(companyId, userId),
    });

    const access = isAdmin ? null : (query.data ?? null);
    const policy = useMemo(() => resolveAgencyNavigationPolicy(access), [access]);

    return {
        access,
        policy,
        isAdmin,
        isAgencyScoped: policy.isAgencyScoped,
        loading: !isAdmin && query.isLoading,
        refetch: query.refetch,
    };
}
