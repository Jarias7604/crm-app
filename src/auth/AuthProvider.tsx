import { createContext, useContext, useEffect, useRef, useState } from 'react';
import type { Session, User } from '@supabase/supabase-js';
import { supabase } from '../services/supabase';
import { queryClient } from '../lib/queryClient';
import type { Profile, Role } from '../types';
import { isPermissionAllowedByCompanyLicense } from '../utils/permissionNormalizer';
import { mfaService } from '../services/mfaService';
import {
    evaluateMfaGate,
    sanitizeMfaPolicy,
    type AalLevel,
    type MfaPolicy,
} from '../utils/mfaPolicy';

export interface AuthMfaState {
    checked: boolean;
    currentLevel: AalLevel;
    nextLevel: AalLevel;
    hasVerifiedFactor: boolean;
    verifiedFactorId: string | null;
    verifiedFactorName: string | null;
    mfaAddonEnabled: boolean;
    companyPolicy: MfaPolicy;
    sessionTimeoutMinutes: number;
    mustVerifyMfa: boolean;
    mustEnrollMfa: boolean;
}

const DEFAULT_MFA_STATE: AuthMfaState = {
    checked: false,
    currentLevel: null,
    nextLevel: null,
    hasVerifiedFactor: false,
    verifiedFactorId: null,
    verifiedFactorName: null,
    mfaAddonEnabled: false,
    companyPolicy: 'off',
    sessionTimeoutMinutes: 30,
    mustVerifyMfa: false,
    mustEnrollMfa: false,
};

interface AuthContextType {
    session: Session | null;
    user: User | null;
    profile: Profile | null;
    loading: boolean;
    mfaState: AuthMfaState;
    refreshMfaState: () => Promise<void>;
    signOut: () => Promise<void>;
    simulatedCompanyId: string | null;
    setSimulatedCompanyId: (id: string | null) => void;
    simulatedRole: Role | null;
    setSimulatedRole: (role: Role | null) => void;
    revertSimulation: () => void; // Clears both role + company atomically
}

const AuthContext = createContext<AuthContextType>({
    session: null,
    user: null,
    profile: null,
    loading: true,
    mfaState: DEFAULT_MFA_STATE,
    refreshMfaState: async () => { },
    signOut: async () => { },
    simulatedCompanyId: null,
    setSimulatedCompanyId: () => { },
    simulatedRole: null,
    setSimulatedRole: () => { },
    revertSimulation: () => { }
});

export const useAuth = () => useContext(AuthContext);

function sanitizeUserFullName(rawName?: string | null, email?: string | null): string {
    const clean = String(rawName || '').trim();
    if (
        !clean ||
        /simulaci[oó]n|platform\s*owner|company_admin|super_admin|collaborator/i.test(clean)
    ) {
        if (email === 'jarias7604@gmail.com' || email === 'jarias@ariasdefense.com') {
            return 'Jimmy Arias';
        }
        return email ? email.split('@')[0] : 'Usuario';
    }
    return clean;
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
    const [session, setSession] = useState<Session | null>(null);
    const [user, setUser] = useState<User | null>(null);
    const [profile, setProfile] = useState<Profile | null>(null);
    const [loading, setLoading] = useState(true);
    const [mfaState, setMfaState] = useState<AuthMfaState>(DEFAULT_MFA_STATE);
    // SECURITY: Only read simulation state if user is super_admin.
    // localStorage persists between sessions — if a company_admin logs in after a super_admin
    // used the simulation debugger, they must NOT inherit the simulated company/role.
    // The actual enforcement happens in fetchProfile (isSimulationEligible check),
    // but we also guard the initial state to prevent leaks in the Sidebar's loadCompany().
    const [simulatedCompanyId, setSimulatedCompanyId] = useState<string | null>(localStorage.getItem('simulated_company_id'));
    const [simulatedRole, setSimulatedRole] = useState<Role | null>(localStorage.getItem('simulated_role') as any);

    // Track previous userId to detect user switches and clear stale cache
    const prevUserIdRef = useRef<string | null>(null);
    // Track current profile for use in realtime callbacks without stale closure
    const profileRef = useRef<Profile | null>(null);
    const inFlightProfileRef = useRef<{ userId: string; promise: Promise<void> } | null>(null);
    const loadingFailsafeRef = useRef<ReturnType<typeof setTimeout> | null>(null);
    const warmCachedUserIdRef = useRef<string | null>(null);


    const handleSetSimulatedCompanyId = (id: string | null) => {
        setSimulatedCompanyId(id);
        if (id) localStorage.setItem('simulated_company_id', id);
        else localStorage.removeItem('simulated_company_id');
        // Re-fetch profile in-memory — no page reload, no logout
        // fetchProfile already reads simulated_role/simulated_company_id from localStorage
        if (user?.id) fetchProfile(user.id, user.email);
    };

    const handleSetSimulatedRole = (role: Role | null) => {
        setSimulatedRole(role);
        if (role) localStorage.setItem('simulated_role', role);
        else localStorage.removeItem('simulated_role');
        // Re-fetch profile in-memory — instant role switch, no redirect
        if (user?.id) fetchProfile(user.id, user.email);
    };

    // ─── Revertir simulación completa (atomic) ───────────────────────────────
    // Clears BOTH simulated role AND company in one operation — single in-memory update.
    const handleRevertSimulation = () => {
        localStorage.removeItem('simulated_role');
        localStorage.removeItem('simulated_company_id');
        setSimulatedRole(null);
        setSimulatedCompanyId(null);
        // Re-fetch as real super_admin — instant, no logout
        if (user?.id) fetchProfile(user.id, user.email);
    };

    useEffect(() => {
        // ⚡ OPTIMISTIC FAST-PATH: pre-hydrate the profile object from sessionStorage so
        // there's no flash once loading flips. We intentionally do NOT flip `loading`
        // here — the initial getSession() below is the single source of truth for auth
        // state. Flipping loading early let ProtectedRoute observe a transient
        // session===null and bounce a just-logged-in user back to /login.
        const cachedRaw = sessionStorage.getItem('crm_cached_profile_v1');
        if (cachedRaw) {
            try {
                const cachedProfile = JSON.parse(cachedRaw);
                // 🛑 Si el perfil guardado en caché estaba pausado o inactivo, eliminarlo de inmediato
                if (cachedProfile?.is_active === false || cachedProfile?.status === 'inactive') {
                    sessionStorage.removeItem('crm_cached_profile_v1');
                    localStorage.removeItem('crm_cached_profile_v1');
                } else if (cachedProfile?.id) {
                    cachedProfile.full_name = sanitizeUserFullName(cachedProfile.full_name, cachedProfile.email);
                    warmCachedUserIdRef.current = cachedProfile.id;
                    setProfile(cachedProfile);
                }
            } catch {
                sessionStorage.removeItem('crm_cached_profile_v1');
            }
        }

        // Failsafe: avoid infinite spinner on slow/broken networks
        loadingFailsafeRef.current = setTimeout(() => setLoading(false), 6000);

        // Get initial session & revalidate in background
        supabase.auth.getSession().then(({ data: { session } }) => {
            setSession(session);
            setUser(session?.user ?? null);
            if (session?.user) {
                if (warmCachedUserIdRef.current === session.user.id) {
                    if (loadingFailsafeRef.current) {
                        clearTimeout(loadingFailsafeRef.current);
                        loadingFailsafeRef.current = null;
                    }
                    setLoading(false);
                }
                // Pasamos el email directamente para evitar carrera con el estado 'session'
                fetchProfile(session.user.id, session.user.email);
            } else {
                if (loadingFailsafeRef.current) {
                    clearTimeout(loadingFailsafeRef.current);
                    loadingFailsafeRef.current = null;
                }
                warmCachedUserIdRef.current = null;
                sessionStorage.removeItem('crm_cached_profile_v1');
                setProfile(null);
                setLoading(false);
            }
        }).catch(() => {
            if (loadingFailsafeRef.current) {
                clearTimeout(loadingFailsafeRef.current);
                loadingFailsafeRef.current = null;
            }
            setLoading(false);
        });

        // Listen for auth changes — clear React Query cache on user switch or logout
        // This prevents stale tenant data from a previous session from being displayed
        const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
            const previousUserId = prevUserIdRef.current;
            const currentUserId = session?.user?.id ?? null;

            // If the user changed (different login) or logged out → wipe all cached queries
            // This is the key fix: prevents Patricia seeing Arias Defense data on login
            if (previousUserId !== currentUserId) {
                queryClient.clear();
            }

            prevUserIdRef.current = currentUserId;
            setSession(session);
            setUser(session?.user ?? null);

            if (session?.user) {
                if (warmCachedUserIdRef.current === session.user.id) {
                    setLoading(false);
                }
                fetchProfile(session.user.id, session.user.email);
            } else {
                if (loadingFailsafeRef.current) {
                    clearTimeout(loadingFailsafeRef.current);
                    loadingFailsafeRef.current = null;
                }
                warmCachedUserIdRef.current = null;
                setProfile(null);
                setLoading(false);
            }
        });

        return () => {
            if (loadingFailsafeRef.current) {
                clearTimeout(loadingFailsafeRef.current);
                loadingFailsafeRef.current = null;
            }
            subscription.unsubscribe();
        };
    }, []);

    // ─────────────────────────────────────────────────────────────────────────
    // ENTERPRISE REALTIME PERMISSION SYNC
    // When admin changes role_permissions in DB → silently refresh affected
    // users' permissions in ~200ms. No F5 required. Same pattern as HubSpot.
    // ─────────────────────────────────────────────────────────────────────────
    useEffect(() => {
        profileRef.current = profile;
    }, [profile]);

    useEffect(() => {
        if (!profile?.id || profile.role === 'super_admin') return;

        const roleId = (profile as any).custom_role_id;
        if (!roleId) return;

        const channel = supabase
            .channel(`role-permissions:${roleId}`)
            .on(
                'postgres_changes',
                {
                    event: '*',
                    schema: 'public',
                    table: 'role_permissions',
                    filter: `role_id=eq.${roleId}`,
                },
                async (_payload) => {
                    // Silently re-fetch permissions from the RPC — no page reload needed
                    const currentProfile = profileRef.current;
                    if (!currentProfile?.id) return;

                    const { data: mergedPerms } = await supabase.rpc('get_user_permissions', {
                        user_id: currentProfile.id
                    });

                    if (mergedPerms && Object.keys(mergedPerms).length > 0) {
                        setProfile(prev => prev ? { ...prev, permissions: mergedPerms } : prev);
                        console.info('✅ Permisos actualizados en tiempo real (Realtime Sync)');
                    }
                }
            )
            .subscribe();

        return () => {
            supabase.removeChannel(channel);
        };
    }, [profile?.id, (profile as any)?.custom_role_id]);

    // ─────────────────────────────────────────────────────────────────────────
    // REALTIME USER STATUS WATCHER (KILL-SWITCH)
    // Si un administrador pausa o desactiva este usuario en Team mientras está
    // usando la aplicación, se detecta el cambio en tiempo real (< 100ms) y se expulsa
    // inmediatamente cerrando la sesión y limpiando la caché.
    // ─────────────────────────────────────────────────────────────────────────
    useEffect(() => {
        if (!user?.id) return;

        const channel = supabase
            .channel(`user-profile-status:${user.id}`)
            .on(
                'postgres_changes',
                {
                    event: 'UPDATE',
                    schema: 'public',
                    table: 'profiles',
                    filter: `id=eq.${user.id}`,
                },
                async (payload) => {
                    const newRow = payload.new as any;
                    const isSuper = newRow?.role === 'super_admin' || newRow?.is_platform_owner === true;
                    if (newRow && !isSuper && (newRow.is_active === false || newRow.status === 'inactive')) {
                        console.warn('⛔ [AuthProvider] Kill-switch activado: usuario pausado por el administrador.');
                        queryClient.clear();
                        sessionStorage.removeItem('crm_cached_profile_v1');
                        localStorage.removeItem('crm_cached_profile_v1');
                        setProfile(null);
                        setSession(null);
                        setUser(null);
                        await supabase.auth.signOut();
                        window.location.href = '/login?paused=true';
                        return;
                    }
                    if (newRow?.permissions && typeof newRow.permissions === 'object') {
                        const wp = newRow.permissions as Record<string, any>;
                        if (wp.wa_access_mode !== undefined) {
                            setProfile(prev => prev ? {
                                ...prev,
                                permissions: {
                                    ...(prev.permissions || {}),
                                    wa_access_mode: wp.wa_access_mode,
                                    wa_chat_all: Boolean(wp.wa_chat_all),
                                    wa_chat_soporte: Boolean(wp.wa_chat_soporte),
                                    wa_chat_leads: Boolean(wp.wa_chat_leads),
                                    wa_soporte_assigned_only: Boolean(wp.wa_soporte_assigned_only),
                                    wa_leads_assigned_only: Boolean(wp.wa_leads_assigned_only),
                                }
                            } : prev);
                        }
                    }
                }
            )
            .subscribe();

        return () => {
            supabase.removeChannel(channel);
        };
    }, [user?.id]);

    const fetchProfile = (userId: string, _userEmail?: string): Promise<void> => {
        if (inFlightProfileRef.current?.userId === userId) {
            return inFlightProfileRef.current.promise;
        }

        const profileTimer = setTimeout(() => setLoading(false), 6000);
        const run = (async () => {
        try {
            // 1. FETCH PROFILE (using maybeSingle to gracefully handle brand new registrations without profile rows)
            let { data, error } = await supabase
                .from('profiles')
                .select('id, email, role, company_id, full_name, phone, status, is_active, created_at, custom_role_id, permissions, is_platform_owner')
                .eq('id', userId)
                .maybeSingle();

            if (error) {
                console.error('[AuthProvider] Error fetching profile:', error);
            }

            // ✨ AUTO-PROVISION TENANT (Self-service SaaS Signup)
            // Reads company name from BOTH localStorage (same-tab flow)
            // AND session.user_metadata (cross-browser/cross-tab confirmation flow)
            if (!data || !data.company_id) {
                const { data: currentSession } = await supabase.auth.getSession();
                const pendingCompanyName =
                    localStorage.getItem('pending_company_name') ||
                    currentSession?.session?.user?.user_metadata?.pending_company_name ||
                    session?.user?.user_metadata?.pending_company_name ||
                    'Mi Empresa';

                if (pendingCompanyName) {
                    console.info('[AuthProvider] 🚀 Provisioning new tenant:', pendingCompanyName);
                    const { data: tenantResult, error: rpcError } = await supabase.rpc('register_new_tenant', {
                        company_name: pendingCompanyName
                    });

                    if (rpcError) {
                        console.error('[AuthProvider] register_new_tenant failed:', rpcError);
                    } else {
                        console.info('[AuthProvider] ✅ Tenant provisioned successfully:', tenantResult);
                        localStorage.removeItem('pending_company_name');
                        // Also clear from user_metadata
                        await supabase.auth.updateUser({ data: { pending_company_name: null } });

                        // Re-fetch profile so company_id and permissions are populated
                        const { data: updatedProfile } = await supabase
                            .from('profiles')
                            .select('id, email, role, company_id, full_name, phone, status, is_active, created_at, custom_role_id, permissions, is_platform_owner')
                            .eq('id', userId)
                            .maybeSingle();

                        if (updatedProfile) {
                            data = updatedProfile;

                            // 🎉 Fire welcome email (non-blocking — never breaks signup flow)
                            if (updatedProfile.company_id && updatedProfile.email) {
                                const supabaseUrl = import.meta.env.VITE_SUPABASE_URL as string;
                                const supabaseKey = import.meta.env.VITE_SUPABASE_ANON_KEY as string;
                                fetch(`${supabaseUrl}/functions/v1/transactional-email`, {
                                    method: 'POST',
                                    headers: {
                                        'Content-Type': 'application/json',
                                        'apikey': supabaseKey ?? '',
                                        'Authorization': `Bearer ${supabaseKey ?? ''}`,
                                    },
                                    body: JSON.stringify({
                                        type: 'welcome',
                                        companyId: updatedProfile.company_id,
                                        adminEmail: updatedProfile.email,
                                        adminName: updatedProfile.full_name || updatedProfile.email,
                                        companyName: pendingCompanyName,
                                        trialDays: 14,
                                    }),
                                }).catch(e => console.warn('[AuthProvider] Welcome email error (non-critical):', e));
                            }
                        }
                    }
                }
            }

            if (!data) {
                console.warn('[AuthProvider] No profile could be loaded or created for user:', userId);
                setLoading(false);
                return;
            }

            // 🛑 CHECK DE SEGURIDAD CRÍTICO: Cuenta pausada o inactiva
            // Si el colaborador está pausado (is_active === false o status === 'inactive'),
            // se le expulsa inmediatamente para proteger la seguridad de la empresa.
            const isSuperUser = data?.role === 'super_admin' || data?.is_platform_owner === true;
            if (!isSuperUser && (data.is_active === false || data.status === 'inactive')) {
                console.warn('[AuthProvider] ⛔ Cuenta pausada o inactiva detectada. Expulsando usuario:', userId);
                queryClient.clear();
                sessionStorage.removeItem('crm_cached_profile_v1');
                localStorage.removeItem('crm_cached_profile_v1');
                setProfile(null);
                setSession(null);
                setUser(null);
                await supabase.auth.signOut();
                setLoading(false);
                if (window.location.pathname !== '/login') {
                    window.location.href = '/login?paused=true';
                }
                return;
            }

            // 🛑 PLATFORM OWNER BYPASS (Reemplaza el antiguo hardcodeo inseguro)
            if (data?.is_platform_owner) {
                console.warn('⚡ LIBERANDO INTERFAZ (PLATFORM OWNER BYPASS)');
                
                const simRole = localStorage.getItem('simulated_role');
                const simCompanyId = localStorage.getItem('simulated_company_id');
                
                const masterCompanyId = simCompanyId || data.company_id || '7a582ba5-f7d0-4ae3-9985-35788deb1c30';
                const finalRole = (simRole as any) || 'super_admin';
                const realFullName = sanitizeUserFullName(data.full_name, _userEmail || data.email);

                // Auto-repair DB profile full_name if it was ever set to Platform Owner or Simulación
                if (data.full_name !== realFullName) {
                    supabase.from('profiles').update({ full_name: realFullName }).eq('id', userId).then(() => {});
                }

                const bypassProfile: Profile = {
                    id: userId,
                    email: _userEmail || data.email,
                    role: finalRole,
                    company_id: masterCompanyId,
                    full_name: realFullName,
                    phone: data.phone || '+503 0000-0000',
                    status: 'active',
                    created_at: data.created_at || new Date().toISOString(),
                    is_platform_owner: true,
                    permissions: {}
                };
                
                // Habilitar permisos según el ROL FINAL
                const allPerms = [
                    'leads', 'clients', 'clientes', 'pipeline', 'quotes', 'marketing', 'call_bot', 
                    'tickets', 'inventory', 'team_manage', 'team_view_assigned', 
                    'dashboard_full', 'pricing', 'paquetes', 'financial_rules', 'items', 
                    'calendar', 'loss_reasons', 'chat', 'branding', 'dashboard_filter_dates', 
                    'ai_agents', 'admin_companies', 'onboarding', 'reports', 'view_financials',
                    'invoices', 'facturas'
                ];
                
                allPerms.forEach(p => { 
                    if (finalRole !== 'super_admin' && ['companies', 'audit_log', 'admin_companies', 'admin_audit'].includes(p)) {
                        bypassProfile.permissions![p] = false;
                    } else if (finalRole === 'collaborator' && ['marketing', 'pricing', 'paquetes', 'financial_rules', 'team_manage', 'view_financials'].includes(p)) {
                        bypassProfile.permissions![p] = false;
                    } else {
                        bypassProfile.permissions![p] = true; 
                    }
                });
                
                setProfile(bypassProfile);
                setLoading(false);
                return;
            }



            // ─────────────────────────────────────────────────────────────────
            // PERMISSION RESOLUTION — Single Source of Truth (SSOT)
            // The RPC get_user_permissions is the ONLY authority:
            //   1. super_admin  → full catalog
            //   2. custom_role  → role_permissions table (deterministic)
            //   3. company_admin (no custom_role) → company allowed_permissions
            //   4. everyone else → {} (no access)
            // We only apply company license intersection as a final guardrail.
            // ─────────────────────────────────────────────────────────────────
            let activePerms: Record<string, boolean> = {};

            // Run RPC — it now handles all permission logic deterministically
            const permsResult = await supabase.rpc('get_user_permissions', { user_id: userId });

            if (permsResult.data && Object.keys(permsResult.data).length > 0) {
                activePerms = permsResult.data as Record<string, boolean>;
                console.info('✅ Permisos cargados via RPC get_user_permissions (SSOT)');
            } else {
                console.warn('[AuthProvider] RPC returned empty permissions for user:', userId);
            }

            // ─────────────────────────────────────────────────────────────────
            // COMPANY LICENSE INTERSECTION (final guardrail — non-super_admin only)
            // Limits active permissions to modules the company has licensed.
            // Uses a direct key-match + module prefix approach.
            // Infra keys (team_*, dashboard_*, branding, etc.) are always allowed.
            // ─────────────────────────────────────────────────────────────────
            if (data && data.role !== 'super_admin' && data.company_id) {
                try {
                    const { data: companyData } = await supabase
                        .from('companies')
                        .select('allowed_permissions')
                        .eq('id', data.company_id)
                        .single();

                    const rawLicense = companyData?.allowed_permissions;
                    const companyLicense: string[] = Array.isArray(rawLicense)
                        ? rawLicense.map((k: any) => String(k).trim().toLowerCase())
                        : [];

                    if (companyLicense.length > 0) {
                        const filteredPerms: Record<string, boolean> = {};
                        Object.keys(activePerms).forEach(key => {
                            if (activePerms[key] === true && isPermissionAllowedByCompanyLicense(key, companyLicense)) {
                                filteredPerms[key] = true;
                            }
                        });
                        activePerms = filteredPerms;
                        console.info('🛡️ Permisos intersectados con licencia de empresa (SSOT)');
                    }
                } catch (e) {
                    console.error('[AuthProvider] Error applying company license intersection:', e);
                    // On error: keep activePerms as-is (fail open for non-admin, not fail closed)
                }
            }

            // Preserve explicit per-user WhatsApp access profile configured by Admin
            const rawUserPerms = (data?.permissions && typeof data.permissions === 'object')
                ? (data.permissions as Record<string, any>)
                : {};
            if (rawUserPerms.wa_access_mode) {
                (activePerms as any).wa_access_mode = rawUserPerms.wa_access_mode;
                activePerms.wa_chat_all = Boolean(rawUserPerms.wa_chat_all);
                activePerms.wa_chat_soporte = Boolean(rawUserPerms.wa_chat_soporte);
                activePerms.wa_chat_leads = Boolean(rawUserPerms.wa_chat_leads);
                (activePerms as any).wa_soporte_assigned_only = Boolean(rawUserPerms.wa_soporte_assigned_only);
                (activePerms as any).wa_leads_assigned_only = Boolean(rawUserPerms.wa_leads_assigned_only);
            }

            let finalProfile = { ...data, permissions: activePerms } as Profile;

            // SIMULATION PRIVILEGE CHECK (role-based, no hardcoded IDs)
            // Both super_admin and company_admin users can switch workspaces/simulate roles
            const isSimulationEligible = data?.role === 'super_admin' || data?.role === 'company_admin';

            // APPLY SIMULATION IF ELIGIBLE AND SIMULATION IS ACTIVE
            if (isSimulationEligible) {
                const simRole = localStorage.getItem('simulated_role');
                let simCompanyId = localStorage.getItem('simulated_company_id');

                if (simRole || simCompanyId) {
                    console.warn('⚡ SIMULATION ACTIVE:', { role: simRole, company: simCompanyId });

                    let simPermissions: any = {};
                    let effectiveCompanyId = simCompanyId || data.company_id;
                    let effectiveRole = simRole;

                    // SECURITY: If the user is NOT a real super_admin or platform_owner, they can NEVER simulate super_admin!
                    const isRealSuperUser = data.role === 'super_admin' || data.is_platform_owner === true;
                    if (simRole === 'super_admin' && !isRealSuperUser) {
                        console.warn('🛡️ Access Denied: non-superuser cannot simulate super_admin role.');
                        effectiveRole = null;
                        localStorage.removeItem('simulated_role');
                        setSimulatedRole(null);
                    }

                    // SECURITY: If company_admin is simulating, they can only switch to child companies of their own company
                    if (data.role === 'company_admin' && simCompanyId && simCompanyId !== data.company_id) {
                        try {
                            const { data: targetCompany } = await supabase
                                .from('companies')
                                .select('id, parent_company_id')
                                .eq('id', simCompanyId)
                                .single();
                            
                            if (!targetCompany || targetCompany.parent_company_id !== data.company_id) {
                                console.warn('🛡️ Access Denied: company_admin cannot switch to non-child company.');
                                effectiveCompanyId = data.company_id;
                                localStorage.removeItem('simulated_company_id');
                                setSimulatedCompanyId(null);
                            }
                        } catch (err) {
                            console.error('Error validating child company simulation:', err);
                            effectiveCompanyId = data.company_id;
                        }
                    }

                    // Load permissions for the simulated role from the actual role_permissions table
                    if (effectiveCompanyId && effectiveRole) {
                        try {
                            // 1. Load the company license FIRST
                            const { data: companyData } = await supabase
                                .from('companies')
                                .select('allowed_permissions')
                                .eq('id', effectiveCompanyId)
                                .single();

                            const rawLicense = companyData?.allowed_permissions;
                            const companyLicense: string[] = Array.isArray(rawLicense)
                                ? rawLicense.map(k => String(k).trim().toLowerCase())
                                : [];

                            // 2. ADMIN LOGIC: If simulating an Admin, grant FULL license access immediately.
                            if (effectiveRole === 'company_admin' || effectiveRole === 'super_admin') {
                                simPermissions = {};

                                // Infrastructure permissions
                                ['team_manage', 'team_create_members', 'team_edit_members', 'team_delete_members',
                                    'team_edit_roles', 'team_invite', 'team_toggle_status', 'team_manage_limits', 'team_view_assigned',
                                    'dashboard_filter_dates'].forEach(key => {
                                        simPermissions![key] = true;
                                    });

                                // Licensed permissions
                                companyLicense.forEach(key => {
                                    if (key) simPermissions![key] = true;
                                });
                            }
                            // 3. COLLABORATOR LOGIC (Standard User)
                            else {
                                // Find the most relevant custom_role for this company and base_role
                                const { data: simRolesData } = await supabase
                                    .from('custom_roles')
                                    .select('id, name, company_id')
                                    .or(`company_id.eq.${effectiveCompanyId},company_id.eq.00000000-0000-0000-0000-000000000000`)
                                    .eq('base_role', effectiveRole)
                                    .order('company_id', { ascending: false });

                                const simRoleData = simRolesData?.find(r => r.company_id === effectiveCompanyId)
                                    || simRolesData?.find(r => r.company_id === '00000000-0000-0000-0000-000000000000')
                                    || simRolesData?.[0];

                                if (simRoleData) {
                                    const { data: rolePerms } = await supabase
                                        .from('role_permissions')
                                        .select('permission_key, is_enabled')
                                        .eq('role_id', simRoleData.id);

                                    simPermissions = {};
                                    (rolePerms || []).forEach((rp: any) => {
                                        if (rp.is_enabled && isPermissionAllowedByCompanyLicense(rp.permission_key, companyLicense)) {
                                            simPermissions![rp.permission_key] = true;
                                        }
                                    });
                                }
                            }
                        } catch (e) {
                            console.error('Error loading simulated role permissions:', e);
                        }

                        finalProfile = {
                            ...finalProfile,
                            role: (effectiveRole as any) || finalProfile.role,
                            company_id: effectiveCompanyId || finalProfile.company_id,
                            permissions: simPermissions
                        };
                    } else if (effectiveCompanyId) {
                        // Just simulated company_id, retain role and permissions
                        finalProfile = {
                            ...finalProfile,
                            company_id: effectiveCompanyId
                        };
                    }
                }
            }

            // SECURITY: If the final profile is NEITHER super_admin NOR company_admin, clear any residual
            // simulation state from localStorage.
            if (finalProfile.role !== 'super_admin' && finalProfile.role !== 'company_admin') {
                if (localStorage.getItem('simulated_company_id') || localStorage.getItem('simulated_role')) {
                    console.warn('🛡️ Clearing residual simulation state for non-admin user');
                    localStorage.removeItem('simulated_company_id');
                    localStorage.removeItem('simulated_role');
                    setSimulatedCompanyId(null);
                    setSimulatedRole(null);
                }
            }
            finalProfile.full_name = sanitizeUserFullName(finalProfile.full_name, finalProfile.email);
            setProfile(finalProfile);
            // ⚡ Cache active profile for instant optimistic hydration on reload (only if active)
            if (finalProfile && finalProfile.is_active !== false && finalProfile.status !== 'inactive') {
                sessionStorage.setItem('crm_cached_profile_v1', JSON.stringify(finalProfile));
            }
        } catch (err) {
            console.error('Unexpected error fetching profile:', err);
        } finally {
            clearTimeout(profileTimer);
            if (loadingFailsafeRef.current) {
                clearTimeout(loadingFailsafeRef.current);
                loadingFailsafeRef.current = null;
            }
            if (inFlightProfileRef.current?.userId === userId) {
                inFlightProfileRef.current = null;
            }
            setLoading(false);
        }
        })();

        inFlightProfileRef.current = { userId, promise: run };
        return run;
    };

    const evaluateAndSetMfaState = async (
        activeProfile: Profile | null,
        hasSession: boolean,
    ): Promise<AuthMfaState> => {
        if (!hasSession) {
            const cleared: AuthMfaState = { ...DEFAULT_MFA_STATE, checked: true };
            setMfaState(cleared);
            return cleared;
        }

        try {
            const snap = await mfaService.getAssuranceAndFactors();
            let mfaAddonEnabled = false;
            let companyPolicy: MfaPolicy = 'off';
            let sessionTimeoutMinutes = 30;

            if (activeProfile?.company_id) {
                try {
                    const { data: compSec, error: compErr } = await supabase
                        .from('companies')
                        .select('mfa_addon_enabled, mfa_policy, session_timeout_minutes')
                        .eq('id', activeProfile.company_id)
                        .maybeSingle();

                    if (!compErr && compSec) {
                        mfaAddonEnabled = Boolean((compSec as any).mfa_addon_enabled);
                        companyPolicy = sanitizeMfaPolicy((compSec as any).mfa_policy);
                        const t = Number((compSec as any).session_timeout_minutes);
                        if (Number.isFinite(t) && t >= 5 && t <= 480) {
                            sessionTimeoutMinutes = Math.round(t);
                        }
                    }
                } catch {
                    // Fail-safe fallback if migration columns are not deployed yet
                }
            }

            const isSimulating = Boolean(
                localStorage.getItem('simulated_company_id') ||
                localStorage.getItem('simulated_role'),
            );

            const decision = evaluateMfaGate({
                currentLevel: snap.currentLevel,
                nextLevel: snap.nextLevel,
                hasVerifiedFactor: snap.hasVerifiedFactor,
                mfaAddonEnabled,
                companyPolicy,
                userRole: activeProfile?.role,
                isPlatformOwner: Boolean(activeProfile?.is_platform_owner),
                isSimulating,
            });

            const primaryFactor = snap.verifiedTotpFactors[0] || null;
            const nextState: AuthMfaState = {
                checked: true,
                currentLevel: snap.currentLevel,
                nextLevel: snap.nextLevel,
                hasVerifiedFactor: snap.hasVerifiedFactor,
                verifiedFactorId: primaryFactor?.id || null,
                verifiedFactorName: primaryFactor?.friendly_name || null,
                mfaAddonEnabled,
                companyPolicy,
                sessionTimeoutMinutes,
                mustVerifyMfa: decision.mustVerifyMfa,
                mustEnrollMfa: decision.mustEnrollMfa,
            };

            if (decision.mustVerifyMfa) {
                sessionStorage.removeItem('crm_cached_profile_v1');
            }

            setMfaState(nextState);
            return nextState;
        } catch {
            const fallback: AuthMfaState = { ...DEFAULT_MFA_STATE, checked: true };
            setMfaState(fallback);
            return fallback;
        }
    };

    const refreshMfaState = async () => {
        const { data: { session: liveSession } } = await supabase.auth.getSession();
        if (liveSession) {
            setSession(liveSession);
            setUser(liveSession.user ?? null);
        }
        await evaluateAndSetMfaState(profileRef.current, Boolean(liveSession));
    };

    useEffect(() => {
        if (!session) {
            setMfaState({ ...DEFAULT_MFA_STATE, checked: true });
            return;
        }
        if (profile) {
            evaluateAndSetMfaState(profile, true);
        }
    }, [session?.access_token, profile?.id, profile?.company_id, profile?.role]);

    const signOut = async () => {
        // Clear all cached queries, storage, and simulation state before signing out
        // This ensures the next user who logs in starts with a clean slate
        queryClient.clear();
        sessionStorage.removeItem('crm_cached_profile_v1');
        localStorage.removeItem('crm_cached_profile_v1');
        warmCachedUserIdRef.current = null;
        prevUserIdRef.current = null;
        localStorage.removeItem('simulated_role');
        localStorage.removeItem('simulated_company_id');
        setSimulatedRole(null);
        setSimulatedCompanyId(null);
        setProfile(null);
        setSession(null);
        setUser(null);
        setMfaState({ ...DEFAULT_MFA_STATE, checked: true });
        await supabase.auth.signOut();
    };

    return (
        <AuthContext.Provider value={{
            session, user, profile, loading, mfaState, refreshMfaState, signOut,
            simulatedCompanyId, setSimulatedCompanyId: handleSetSimulatedCompanyId,
            simulatedRole, setSimulatedRole: handleSetSimulatedRole,
            revertSimulation: handleRevertSimulation
        }}>
            {children}
        </AuthContext.Provider>
    );
}
