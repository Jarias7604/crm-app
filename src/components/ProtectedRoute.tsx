import { Navigate, Outlet, useLocation } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { useAuth } from '../auth/AuthProvider';
import { supabase } from '../services/supabase';
import { queryKeys } from '../lib/queryClient';
import { MfaChallengePanel } from './auth/MfaChallengePanel';
import { MfaSetupModal } from './auth/MfaSetupModal';

export default function ProtectedRoute() {
    const { session, loading, profile, mfaState, refreshMfaState, signOut } = useAuth();
    const location = useLocation();

    const isSuperUser = profile?.role === 'super_admin' || Boolean((profile as any)?.is_platform_owner);
    const companyId = profile?.company_id || '';
    const needsSubscriptionCheck = Boolean(!loading && session && companyId && !isSuperUser);

    // Cached 5 min per companyId — NEVER re-fires on every route navigation (location.pathname removed)
    const { data: trialExpired = false, isLoading: subLoading } = useQuery<boolean>({
        queryKey: queryKeys.subscription.status(companyId),
        enabled: needsSubscriptionCheck,
        staleTime: 5 * 60 * 1000,
        gcTime: 10 * 60 * 1000,
        retry: 0,
        queryFn: async () => {
            try {
                const res = await Promise.race([
                    supabase.rpc('get_company_subscription'),
                    new Promise<{ data: null; error: null }>((resolve) =>
                        setTimeout(() => resolve({ data: null, error: null }), 4000)
                    ),
                ]);
                const { data, error } = res as any;
                if (error || !data || !data[0]) return false;
                const sub = data[0];
                const now = new Date();

                if (sub.status === 'trialing' && sub.trial_ends_at) {
                    if (new Date(sub.trial_ends_at) < now) return true;
                }
                if ((sub.status === 'past_due' || sub.status === 'canceled') && sub.current_period_end) {
                    if (new Date(sub.current_period_end) < now) return true;
                }
                return false;
            } catch {
                // Never lock out users on transient network errors
                return false;
            }
        },
    });

    if (loading || (needsSubscriptionCheck && subLoading)) {
        return (
            <div className="flex items-center justify-center min-h-screen bg-[#07070c]">
                <div className="w-8 h-8 border-2 border-indigo-500 border-t-transparent rounded-full animate-spin" />
            </div>
        );
    }

    if (!session) {
        const nextTarget = `${location.pathname}${location.search}${location.hash}`;
        const loginUrl =
            nextTarget && nextTarget !== '/' && !nextTarget.startsWith('/login')
                ? `/login?next=${encodeURIComponent(nextTarget)}`
                : '/login';
        return <Navigate to={loginUrl} replace />;
    }

    // 🛑 SEGURIDAD CRÍTICA: Bloquear colaboradores pausados o inactivos
    if (profile && !isSuperUser && (profile.is_active === false || profile.status === 'inactive')) {
        return <Navigate to="/login?paused=true" replace />;
    }

    // 🛡️ DEFENSA EN PROFUNDIDAD 2FA (Anti-Bypass):
    // Impide acceder por URL directa a cualquier vista del CRM si falta código AAL2
    // o si la empresa exige 2FA obligatorio y el usuario aún no lo ha vinculado.
    if (session && profile && !mfaState.checked) {
        return (
            <div className="flex items-center justify-center min-h-screen bg-[#07070c]">
                <div className="w-8 h-8 border-2 border-indigo-500 border-t-transparent rounded-full animate-spin" />
            </div>
        );
    }

    if (session && mfaState.mustVerifyMfa) {
        return (
            <MfaChallengePanel
                variant="fullscreen"
                email={profile?.email || session.user?.email}
                onVerified={async () => {
                    await refreshMfaState();
                }}
                onRecovered={async () => {
                    await refreshMfaState();
                }}
                onCancel={async () => {
                    await signOut();
                }}
            />
        );
    }

    if (session && mfaState.mustEnrollMfa) {
        return (
            <div className="min-h-screen bg-[#070914]">
                <MfaSetupModal
                    isOpen={true}
                    forced={true}
                    userEmail={profile?.email || session.user?.email}
                    onCompleted={async () => {
                        await refreshMfaState();
                    }}
                    onSignOut={async () => {
                        await signOut();
                    }}
                />
            </div>
        );
    }

    const isBillingExemptRoute =
        location.pathname === '/company/billing' || location.pathname === '/trial-expired';
    if (trialExpired && !isBillingExemptRoute) {
        return <Navigate to="/trial-expired" replace />;
    }

    return <Outlet />;
}
