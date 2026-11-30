import { Navigate, Outlet, useLocation } from 'react-router-dom';
import { useAuth } from '../auth/AuthProvider';
import { useEffect, useState } from 'react';
import { supabase } from '../services/supabase';

export default function ProtectedRoute() {
    const { session, loading, profile } = useAuth();
    const location = useLocation();
    const [trialExpired, setTrialExpired] = useState(false);
    const [subChecked, setSubChecked] = useState(false);

    useEffect(() => {
        // Super admins, platform owners, and users without company_id yet are never blocked
        if (!profile?.company_id || profile?.role === 'super_admin' || (profile as any)?.is_platform_owner) {
            setSubChecked(true);
            return;
        }
        // Don't block on billing page itself
        if (location.pathname === '/company/billing' || location.pathname === '/trial-expired') {
            setSubChecked(true);
            return;
        }

        let cancelled = false;
        const failsafeTimer = setTimeout(() => {
            if (!cancelled) setSubChecked(true);
        }, 4000);

        Promise.resolve(supabase.rpc('get_company_subscription')).then(({ data }) => {
            clearTimeout(failsafeTimer);
            if (cancelled) return;
            if (data && data[0]) {
                const sub = data[0];
                const now = new Date();

                // Check if trial has expired
                if (sub.status === 'trialing' && sub.trial_ends_at) {
                    const trialEnd = new Date(sub.trial_ends_at);
                    if (trialEnd < now) {
                        setTrialExpired(true);
                        setSubChecked(true);
                        return;
                    }
                }

                // Check if subscription period has ended (past_due or canceled + expired)
                if ((sub.status === 'past_due' || sub.status === 'canceled') && sub.current_period_end) {
                    const periodEnd = new Date(sub.current_period_end);
                    if (periodEnd < now) {
                        setTrialExpired(true);
                        setSubChecked(true);
                        return;
                    }
                }
            }
            setSubChecked(true);
        }).catch(() => {
            clearTimeout(failsafeTimer);
            if (!cancelled) setSubChecked(true); // On error, let through — never block on network issues
        });

        return () => {
            cancelled = true;
            clearTimeout(failsafeTimer);
        };
    }, [profile?.company_id, profile?.role, location.pathname]);

    if (loading || !subChecked) {
        return <div className="flex items-center justify-center min-h-screen bg-[#07070c]">
            <div className="w-8 h-8 border-2 border-indigo-500 border-t-transparent rounded-full animate-spin" />
        </div>;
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
    const isSuperUser = profile?.role === 'super_admin' || (profile as any)?.is_platform_owner;
    if (profile && !isSuperUser && (profile.is_active === false || profile.status === 'inactive')) {
        return <Navigate to="/login?paused=true" replace />;
    }

    if (trialExpired) {
        return <Navigate to="/trial-expired" replace />;
    }

    return <Outlet />;
}
