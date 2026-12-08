import { useState, useEffect } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useAuth } from '../auth/AuthProvider';
import { LayoutDashboard, Users, Calendar, Building, LogOut, ShieldCheck, FileText, Settings, ChevronDown, ChevronRight, Package, Layers, Building2, Megaphone, MessageSquare, CreditCard, ChevronLeft, Zap, Search, Bot, XCircle, Network, BarChart3, UserCircle, Headset, TicketIcon, AlertTriangle, UserCheck, BookOpen, PhoneCall, Sparkles, Brain, Target, Globe, Radio, Clock, Calculator, GraduationCap } from 'lucide-react';
import { cn } from '../lib/utils';
import { brandingService } from '../services/branding';
import { supabase } from '../services/supabase';
import type { Company } from '../types';
import toast from 'react-hot-toast';
import { getWaViewerScopes } from '../lib/whatsappScopes';
import { useSocialAgencyAccess } from '../hooks/useSocialAgencyAccess';


interface SidebarTheme {
    bg: string;
    border: string;
    headerBg: string;
    text: string;
    textHover: string;
    bgHover: string;
    activeBg: string;
    activeText: string;
    activeShadow: string;
    subText: string;
    logoText: string;
    subActive: string;
    subInactive: string;
}

const THEMES: Record<string, SidebarTheme> = {
    slate: {
        bg: 'bg-[#0f172a]',
        border: 'border-[#1e293b]',
        headerBg: 'bg-[#0f172a]',
        text: 'text-gray-400',
        textHover: 'text-white hover:text-white',
        bgHover: 'hover:bg-[#1e293b]',
        activeBg: 'bg-blue-600',
        activeText: 'text-white',
        activeShadow: 'shadow-lg shadow-blue-900/40',
        subText: 'text-gray-500',
        logoText: 'text-white',
        subActive: 'text-blue-400 bg-blue-500/5',
        subInactive: 'text-gray-500 hover:text-gray-300 hover:bg-[#1e293b]/50'
    },
    carbon: {
        bg: 'bg-[#121212]',
        border: 'border-[#262626]',
        headerBg: 'bg-[#121212]',
        text: 'text-neutral-400',
        textHover: 'text-white hover:text-white',
        bgHover: 'hover:bg-[#262626]',
        activeBg: 'bg-white',
        activeText: 'text-black',
        activeShadow: 'shadow-lg shadow-white/10',
        subText: 'text-neutral-500',
        logoText: 'text-white',
        subActive: 'text-white bg-white/5',
        subInactive: 'text-neutral-500 hover:text-neutral-200 hover:bg-[#262626]/50'
    },
    indigo: {
        bg: 'bg-[#0b0f19]',
        border: 'border-[#1a2035]',
        headerBg: 'bg-[#0b0f19]',
        text: 'text-indigo-200/60',
        textHover: 'text-white hover:text-white',
        bgHover: 'hover:bg-[#1e293b]/50',
        activeBg: 'bg-[#4449AA]',
        activeText: 'text-white',
        activeShadow: 'shadow-lg shadow-[#4449AA]/40',
        subText: 'text-indigo-300/40',
        logoText: 'text-white',
        subActive: 'text-indigo-400 bg-indigo-50/5',
        subInactive: 'text-indigo-300/40 hover:text-indigo-100 hover:bg-[#1a2035]/50'
    },
    light_minimal: {
        bg: 'bg-[#f8fafc]',
        border: 'border-[#e2e8f0]',
        headerBg: 'bg-[#f8fafc]',
        text: 'text-slate-600',
        textHover: 'text-slate-900 hover:text-slate-900',
        bgHover: 'hover:bg-slate-100',
        activeBg: 'bg-blue-600',
        activeText: 'text-white',
        activeShadow: 'shadow-lg shadow-blue-500/25',
        subText: 'text-slate-500',
        logoText: 'text-slate-900',
        subActive: 'text-blue-600 bg-blue-50',
        subInactive: 'text-slate-500 hover:text-slate-800 hover:bg-slate-100'
    },
    nordic_sand: {
        bg: 'bg-[#fafaf9]',
        border: 'border-[#e7e5e4]',
        headerBg: 'bg-[#fafaf9]',
        text: 'text-stone-600',
        textHover: 'text-stone-900 hover:text-stone-900',
        bgHover: 'hover:bg-stone-100/70',
        activeBg: 'bg-stone-900',
        activeText: 'text-white',
        activeShadow: 'shadow-md shadow-stone-900/10',
        subText: 'text-stone-500',
        logoText: 'text-stone-900',
        subActive: 'text-stone-900 bg-stone-100',
        subInactive: 'text-stone-500 hover:text-stone-800 hover:bg-stone-100/50'
    },
    mint_sage: {
        bg: 'bg-[#f4f7f5]',
        border: 'border-[#d1ded6]',
        headerBg: 'bg-[#f4f7f5]',
        text: 'text-emerald-900/70',
        textHover: 'text-emerald-950 hover:text-emerald-950',
        bgHover: 'hover:bg-emerald-950/5',
        activeBg: 'bg-emerald-800',
        activeText: 'text-white',
        activeShadow: 'shadow-md shadow-emerald-800/15',
        subText: 'text-emerald-700/60',
        logoText: 'text-emerald-950',
        subActive: 'text-emerald-800 bg-emerald-950/5',
        subInactive: 'text-emerald-600 hover:text-emerald-800 hover:bg-emerald-950/5'
    },
    lilac_mist: {
        bg: 'bg-[#fafafc]',
        border: 'border-[#e5e5f0]',
        headerBg: 'bg-[#fafafc]',
        text: 'text-indigo-950/60',
        textHover: 'text-indigo-950 hover:text-indigo-950',
        bgHover: 'hover:bg-indigo-950/5',
        activeBg: 'bg-indigo-600',
        activeText: 'text-white',
        activeShadow: 'shadow-md shadow-indigo-600/20',
        subText: 'text-indigo-900/50',
        logoText: 'text-indigo-950',
        subActive: 'text-indigo-650 bg-indigo-50',
        subInactive: 'text-indigo-600 hover:text-indigo-950 hover:bg-indigo-950/5'
    },
    salesforce_light: {
        bg: 'bg-[#f3f2f1]',
        border: 'border-[#dddbda]',
        headerBg: 'bg-[#f3f2f1]',
        text: 'text-[#180808]/70',
        textHover: 'text-[#080707] hover:text-[#080707]',
        bgHover: 'hover:bg-[#eae8e5]',
        activeBg: 'bg-[#0176d3]',
        activeText: 'text-white',
        activeShadow: 'shadow-md shadow-[#0176d3]/25',
        subText: 'text-[#514f4d]',
        logoText: 'text-[#080707]',
        subActive: 'text-[#0176d3] bg-[#eae8e5]',
        subInactive: 'text-[#514f4d] hover:text-[#080707] hover:bg-[#eae8e5]'
    },
    salesforce_dark: {
        bg: 'bg-[#032d60]',
        border: 'border-[#011e41]',
        headerBg: 'bg-[#032d60]',
        text: 'text-blue-100/70',
        textHover: 'text-white hover:text-white',
        bgHover: 'hover:bg-[#011e41]/50',
        activeBg: 'bg-[#0176d3]',
        activeText: 'text-white',
        activeShadow: 'shadow-md shadow-[#0176d3]/35',
        subText: 'text-blue-200/60',
        logoText: 'text-white',
        subActive: 'text-white bg-[#011e41]',
        subInactive: 'text-blue-100/60 hover:text-white hover:bg-[#011e41]/45'
    },
    pure_white: {
        bg: 'bg-white',
        border: 'border-slate-100',
        headerBg: 'bg-white',
        text: 'text-gray-600',
        textHover: 'text-gray-900 hover:text-gray-900',
        bgHover: 'hover:bg-gray-50',
        activeBg: 'bg-[#4449AA]',
        activeText: 'text-white',
        activeShadow: 'shadow-lg shadow-[#4449AA]/25',
        subText: 'text-gray-500',
        logoText: 'text-gray-900',
        subActive: 'text-[#4449AA] bg-indigo-50',
        subInactive: 'text-gray-500 hover:text-gray-800 hover:bg-gray-50'
    }
};

export default function Sidebar({ isCollapsed, onToggle }: { isCollapsed: boolean, onToggle: () => void }) {
    const { profile, signOut, setSimulatedCompanyId, setSimulatedRole, simulatedCompanyId, revertSimulation } = useAuth();
    const { policy: agencyPolicy, isAgencyScoped } = useSocialAgencyAccess();
    const location = useLocation();
    const navigate = useNavigate();
    const { t, i18n } = useTranslation();

    interface NavItem {
        id?: string;
        name: string;
        href: string;
        icon: any;
        current: boolean;
        subItems?: { name: string; href: string; icon: any; badge?: number }[];
    }
    const isCallBotEnabled = import.meta.env.VITE_SHOW_CALL_BOT === 'true';
    const configPaths = ['/company/billing', '/company/branding', '/company/integrations', '/catalogo', '/financial-rules', '/loss-reasons', '/industries', '/lead-sources', '/admin/call-bot'];
    const marketingPaths = ['/marketing', '/marketing/email', '/marketing/lead-hunter', '/marketing/ai-agents', '/marketing/settings', '/marketing/cockpit', '/marketing/engine-config', '/marketing/predictions'];
    const socialPaths = ['/marketing/social', '/marketing/planning', '/marketing/flyers', '/company/social-accounts'];
    const teamPaths = ['/company/team', '/company/teams', '/company/performance', '/company/payroll', '/company/training'];
    const [configOpen, setConfigOpen] = useState(configPaths.some(path => location.pathname === path));

    // Only one accordion open at a time
    const getInitialAccordion = () => {
        if (socialPaths.some(path => location.pathname.startsWith(path) || location.pathname === path)) return 'social';
        if (marketingPaths.some(path => location.pathname.startsWith(path) && !location.pathname.startsWith('/marketing/chat'))) return 'marketing';
        if (location.pathname.startsWith('/support')) return 'service_hub';
        if (teamPaths.some(path => location.pathname.startsWith(path))) return 'team';
        if (location.pathname.startsWith('/leads')) return 'leads';
        return null;
    };
    const [openAccordion, setOpenAccordion] = useState<string | null>(getInitialAccordion());
    const [company, setCompany] = useState<Company | null>(null);
    const [debugOpen, setDebugOpen] = useState(false);
    const [hotLeadCount, setHotLeadCount] = useState(0);
    const [companiesList, setCompaniesList] = useState<Company[]>([]);
    const [trialDaysLeft, setTrialDaysLeft] = useState<number | null>(null);

    useEffect(() => {
        const isEligible = profile?.role === 'super_admin' || 
                           (profile as any)?.is_platform_owner === true ||
                           profile?.email?.toLowerCase() === 'jarias7604@gmail.com' || 
                           profile?.email?.toLowerCase() === 'jarias@ariasdefense.com';
        if (isEligible) {
            loadAllCompanies();
        }
    }, [profile]);

    const loadAllCompanies = async () => {
        try {
            const { data, error } = await supabase
                .from('companies')
                .select('id, name')
                .order('name');
            if (error) throw error;
            if (data) setCompaniesList(data as Company[]);
        } catch (err) {
            console.error('Error loading companies for sidebar selector:', err);
        }
    };

    const [workspaces, setWorkspaces] = useState<Company[]>([]);

    useEffect(() => {
        if (profile?.company_id && (profile?.role === 'company_admin' || profile?.role === 'super_admin')) {
            // Serve from sessionStorage cache immediately for instant workspace switcher
            const cachedWs = sessionStorage.getItem(`crm_workspaces_${profile.company_id}`);
            if (cachedWs) {
                try { setWorkspaces(JSON.parse(cachedWs)); } catch {}
            }
            // Load fresh data immediately (no defer)
            loadWorkspaces();
        }
    }, [profile?.company_id, profile?.role]);

    // Listen for child company creations/deletions/updates to refresh workspace selector in real-time
    useEffect(() => {
        const handleRefreshWorkspaces = () => loadWorkspaces();
        window.addEventListener('refresh-workspaces', handleRefreshWorkspaces);
        return () => window.removeEventListener('refresh-workspaces', handleRefreshWorkspaces);
    }, [profile?.company_id]);

    const loadWorkspaces = async () => {
        try {
            let parentId = profile?.company_id;
            if (!parentId) return;

            const { data: currentComp } = await supabase
                .from('companies')
                .select('id, parent_company_id')
                .eq('id', parentId)
                .single();

            if (currentComp?.parent_company_id) {
                parentId = currentComp.parent_company_id;
            }

            const { data, error } = await supabase
                .from('companies')
                .select('id, name, logo_url, parent_company_id')
                .or(`id.eq.${parentId},parent_company_id.eq.${parentId}`)
                .order('name');

            if (error) throw error;
            if (data) {
                setWorkspaces(data as unknown as Company[]);
                sessionStorage.setItem(`crm_workspaces_${profile?.company_id}`, JSON.stringify(data));
            }
        } catch (err) {
            console.error('Error loading workspaces:', err);
        }
    };


    useEffect(() => {
        if (profile?.company_id) {
            loadCompany();
        } else if (profile?.role === 'super_admin' && !simulatedCompanyId) {
            setCompany({ name: 'System Administration' } as Company);
        }
    }, [profile?.company_id, profile?.role, simulatedCompanyId]);

    // Defer hot leads polling to run in background after main page is visible
    useEffect(() => {
        if (!profile?.company_id || isAgencyScoped) return;
        const fetchHotLeads = async () => {
            try {
                const { count } = await supabase
                    .from('lead_ai_memory')
                    .select('id', { count: 'exact', head: true })
                    .eq('company_id', profile.company_id)
                    .eq('next_action', 'cierre_inminente');
                setHotLeadCount(count || 0);
            } catch { /* silently ignore */ }
        };
        // Fetch immediately, then poll every 60s
        fetchHotLeads();
        const interval = setInterval(fetchHotLeads, 60000);
        return () => clearInterval(interval);
    }, [profile?.company_id]);

    // Defer trial days fetch to run in background
    useEffect(() => {
        if (!profile?.company_id) return;
        // Super admins and platform owners always have full access — skip trial logic
        if (profile?.role === 'super_admin' || (profile as any)?.is_platform_owner) {
            setTrialDaysLeft(null);
            return;
        }
        const fetchTrial = async () => {
            try {
                const { data } = await supabase
                    .from('company_subscriptions')
                    .select('status, trial_ends_at')
                    .eq('company_id', profile.company_id)
                    .single();
                if (data?.status === 'trialing' && data?.trial_ends_at) {
                    const days = Math.max(0, Math.ceil(
                        (new Date(data.trial_ends_at).getTime() - Date.now()) / 86400000
                    ));
                    setTrialDaysLeft(days);
                } else {
                    setTrialDaysLeft(null);
                }
            } catch { /* silent */ }
        };
        const timer = setTimeout(fetchTrial, 2000);
        return () => clearTimeout(timer);
    }, [profile?.company_id]);

    // Reload branding when wizard or branding page saves changes
    useEffect(() => {
        const handleBrandingUpdate = () => loadCompany();
        window.addEventListener('company-branding-updated', handleBrandingUpdate);
        return () => window.removeEventListener('company-branding-updated', handleBrandingUpdate);
    }, [simulatedCompanyId, profile?.company_id]);

    // NOTE: ChatHub conversations are prefetched on hover of the "Mensajes" link only
    // (see onHover below). The old always-on prefetch here fired the heavy
    // marketing_conversations query on EVERY page load, saturating the connection pool
    // and delaying data on Leads/Dashboard/etc. by several seconds. Removed on purpose.

    const loadCompany = async () => {
        try {
            // SECURITY: Only apply simulatedCompanyId when the user is super_admin.
            // If simulatedCompanyId is in localStorage from a previous super_admin session,
            // a company_admin must NEVER inherit it — always use their own profile.company_id.
            const isSuperAdmin = profile?.role === 'super_admin';
            const effectiveCompanyId = (isSuperAdmin && simulatedCompanyId) 
                ? simulatedCompanyId 
                : profile?.company_id;

            if (!effectiveCompanyId) return;

            const { data, error } = await supabase
                .from('companies')
                .select('*')
                .eq('id', effectiveCompanyId)
                .single();

            if (error) throw error;
            if (data) {
                setCompany(data as Company);
                if (data.features && typeof data.features === 'object') {
                    const themeVal = (data.features as any).sidebar_theme;
                    if (themeVal) {
                        localStorage.setItem(`sidebar_theme_${effectiveCompanyId}`, themeVal);
                    }
                }
                const compLang = String((data as any).language || '').toLowerCase();
                if (!localStorage.getItem('i18nextLng') && (compLang === 'en' || compLang === 'es')) {
                    i18n.changeLanguage(compLang);
                }
            }
        } catch (error) {
            console.error('Error loading company branding for sidebar:', error);
        }
    };

    // --- PERMISSION LOGIC ---
    const canAccess = (key: string) => {
        if (!profile) return false;
        if (profile.permissions?.[key] === true) return true;
        
        // Si es una clave base (ej: 'clientes'), permitir si tiene algún permiso granular
        const hasGranular = Object.keys(profile.permissions || {}).some(
            k => k.startsWith(`${key}.`) && profile.permissions?.[k] === true
        );
        if (hasGranular) return true;
        
        return false;
    };

    const isSuperOrAdmin = profile?.role === 'super_admin' || profile?.role === 'company_admin';

    const navigation: NavItem[] = isAgencyScoped
        ? [
              ...(agencyPolicy.canPlanning
                  ? [
                        {
                            name: 'Planning',
                            href: '/marketing/planning',
                            icon: Calendar,
                            current:
                                location.pathname === '/marketing/planning' &&
                                !location.search.includes('tab=analytics'),
                        },
                    ]
                  : []),
              ...(agencyPolicy.canMetaAds
                  ? [
                        {
                            name: 'Campañas Meta',
                            href: '/marketing/planning?tab=analytics',
                            icon: Megaphone,
                            current:
                                location.pathname === '/marketing/planning' &&
                                (location.search.includes('tab=analytics') || !agencyPolicy.canPlanning),
                        },
                    ]
                  : []),
              ...(agencyPolicy.canPublish
                  ? [
                        {
                            name: t('sidebar.socialDashboard') || 'Panel de Publicación',
                            href: '/marketing/social',
                            icon: LayoutDashboard,
                            current: location.pathname.startsWith('/marketing/social'),
                        },
                    ]
                  : []),
          ]
        : [
              {
                  name: t('sidebar.dashboard'),
                  href: '/dashboard',
                  icon: LayoutDashboard,
                  current: location.pathname === '/' || location.pathname === '/dashboard',
              },
          ];

    if (!isAgencyScoped && (canAccess('leads') || profile?.role === 'super_admin')) {
        navigation.push({
            id: 'leads',
            name: t('sidebar.leads'),
            href: '/leads',
            icon: Users,
            current: location.pathname.startsWith('/leads'),
            subItems: [
                { name: t('sidebar.allLeads'), href: '/leads', icon: Users },
                {
                    name: t('sidebar.readyToBuy'),
                    href: '/leads',
                    icon: Target,
                    badge: hotLeadCount,
                    onClick: () => navigate('/leads?ready=1')
                } as any,
                ...(isSuperOrAdmin
                    ? [{ name: 'Calificador IA', href: '/leads/calificador-ia', icon: Bot }]
                    : []),
            ]
        });
    }

    if (!isAgencyScoped && (canAccess('clientes') || profile?.role === 'super_admin')) {
        navigation.push({ name: t('sidebar.clients'), href: '/clientes', icon: UserCheck, current: location.pathname.startsWith('/clientes') });
    }

    if (!isAgencyScoped && (canAccess('proyectos') || profile?.role === 'super_admin')) {
        navigation.push({ name: t('sidebar.projects'), href: '/proyectos', icon: Layers, current: location.pathname.startsWith('/proyectos') });
    }

    if (!isAgencyScoped) {
        navigation.push({
            name: 'Mi Jornada',
            href: '/mi-jornada',
            icon: Clock,
            current: location.pathname === '/mi-jornada'
        });
    }

    if (!isAgencyScoped && (canAccess('quotes') || profile?.role === 'super_admin')) {
        navigation.push({ name: t('sidebar.quotes'), href: '/cotizaciones', icon: FileText, current: location.pathname === '/cotizaciones' });
    }

    if (!isAgencyScoped && (canAccess('invoices') || profile?.role === 'super_admin')) {
        navigation.push({ name: 'Facturas', href: '/facturas', icon: FileText, current: location.pathname.startsWith('/facturas') });
    }

    if (!isAgencyScoped && (profile?.role === 'super_admin' || profile?.role === 'company_admin')) {
        navigation.push({ name: t('sidebar.billing'), href: '/company/billing', icon: CreditCard, current: location.pathname.startsWith('/company/billing') });
    }

    if (!isAgencyScoped && (canAccess('finanzas') || profile?.role === 'super_admin')) { 
        navigation.push({ name: t('sidebar.finances'), href: '/finanzas', icon: CreditCard, current: location.pathname.startsWith('/finanzas') });
    }

    if (!isAgencyScoped && (canAccess('calendar') || profile?.role === 'super_admin')) {
        const calendarSubItems: any[] = [
            { name: t('sidebar.calendar'), href: '/calendar', icon: Calendar },
        ];
        if (profile?.role === 'super_admin' || profile?.role === 'company_admin') {
            calendarSubItems.push({ name: t('sidebar.myAgenda'), href: '/calendar/booking', icon: BookOpen });
        }
        navigation.push({
            id: 'calendar',
            name: t('sidebar.calendar'),
            href: '/calendar',
            icon: Calendar,
            current: location.pathname.startsWith('/calendar'),
            subItems: calendarSubItems
        });
    }

    if (!isAgencyScoped && (canAccess('dashboard_full') || canAccess('reports') || profile?.role === 'super_admin')) {
        navigation.push({ name: t('sidebar.reportsBi'), href: '/reports', icon: BarChart3, current: location.pathname.startsWith('/reports') });
    }

    // Academia & Training (Módulo visible directamente para Administradores y Agentes)
    if (!isAgencyScoped) {
        navigation.push({
            name: 'Academia & Training',
            href: isSuperOrAdmin ? '/company/training' : '/training',
            icon: GraduationCap,
            current: location.pathname.startsWith('/company/training') || location.pathname.startsWith('/training')
        });
    }

    const waScopes = getWaViewerScopes(profile);
    const hasChatAccess = canAccess('chat') || waScopes.any;
    if (!isAgencyScoped && (canAccess('tickets') || profile?.role === 'super_admin')) {
        // Support Platform
        navigation.push({
            id: 'service_hub',
            name: t('sidebar.serviceHub'),
            href: '/support/tickets',
            icon: Headset,
            current: location.pathname.startsWith('/support'),
            subItems: [
                ...(hasChatAccess ? [{ name: t('sidebar.whatsappChat', 'Chat WhatsApp'), href: '/support/chat', icon: MessageSquare }] : []),
                { name: t('sidebar.clientRequests', 'Solicitudes Clientes'), href: '/support/solicitudes', icon: Globe },
                { name: t('sidebar.tickets'), href: '/support/tickets', icon: TicketIcon },
                { name: t('sidebar.supportAiQa', 'Inteligencia & QA (IA)'), href: '/support/intelligence', icon: Brain },
                { name: t('sidebar.overdue'), href: '/support/atrasados', icon: AlertTriangle },
                { name: t('sidebar.manualCrm'), href: '/support/manual', icon: BookOpen },
            ]
        });
    } else if (!isAgencyScoped && hasChatAccess) {
        // Sales users without Service Hub: only the WhatsApp chat when licensed for the company.
        navigation.push({
            name: t('sidebar.whatsappChat', 'Chat WhatsApp'),
            href: '/support/chat',
            icon: MessageSquare,
            current: location.pathname.startsWith('/support/chat'),
        });
    }

    if (!isAgencyScoped && canAccess('marketing')) {
        navigation.push({
            id: 'marketing',
            name: t('sidebar.marketingHub'),
            href: '/marketing',
            icon: Megaphone,
            current: location.pathname.startsWith('/marketing') && !location.pathname.startsWith('/marketing/chat') && !socialPaths.some(p => location.pathname.startsWith(p)),
            subItems: [
                { name: t('sidebar.dashboard'), href: '/marketing', icon: LayoutDashboard },
                { name: t('sidebar.campaigns'), href: '/marketing/email', icon: Zap },
                { name: t('sidebar.leadHunter'), href: '/marketing/lead-hunter', icon: Search },
                { name: t('sidebar.aiAgents'), href: '/marketing/ai-agents', icon: Bot },
                { name: t('sidebar.cockpitAi'), href: '/marketing/cockpit', icon: Brain, badge: hotLeadCount },
                { name: t('sidebar.oracleAi'), href: '/marketing/predictions', icon: Target },
                { name: t('sidebar.salesEngine'), href: '/marketing/engine-config', icon: Zap },
                { name: t('sidebar.settings'), href: '/marketing/settings', icon: Settings },
            ]
        });
    }

    // Independent Social Planning / Social Media Hub module (can be licensed standalone without full Marketing Hub!)
    const hasSocialPlanningLicense =
        canAccess('social_planning') ||
        Boolean((company?.features as any)?.ai_content_studio_enabled && canAccess('marketing'));
    const hasSocialHubAccess = !isAgencyScoped && (hasSocialPlanningLicense || canAccess('marketing'));
    if (hasSocialHubAccess) {
        const planningEnabled =
            canAccess('social_planning') ||
            Boolean((company?.features as any)?.ai_content_studio_enabled);
        const canConnectSocialAccounts =
            profile?.role === 'super_admin' ||
            profile?.role === 'company_admin' ||
            canAccess('social_planning.accounts');
        navigation.push({
            id: 'social',
            name: t('sidebar.socialMediaHub') || 'Social Media Hub',
            href: planningEnabled ? '/marketing/planning' : '/marketing/social',
            icon: Globe,
            current: socialPaths.some(path => location.pathname.startsWith(path) || location.pathname === path),
            subItems: [
                ...(planningEnabled ? [{ name: t('sidebar.planning', 'Planning'), href: '/marketing/planning', icon: Calendar }] : []),
                { name: t('sidebar.socialDashboard') || 'Panel de Publicación', href: '/marketing/social', icon: LayoutDashboard },
                ...(canAccess('marketing') ? [{ name: t('sidebar.flyerStudio'), href: '/marketing/flyers', icon: Sparkles }] : []),
                ...(canConnectSocialAccounts ? [{ name: t('sidebar.connectedAccounts') || 'Cuentas Conectadas', href: '/company/social-accounts', icon: Network }] : []),
            ]
        });
    }

    // Independent CRM Creative Agent SaaS module (fail-closed: Super Admin only by default; requires explicit company license + user permission)
    const isSuperPlatform = profile?.role === 'super_admin' || Boolean((profile as any)?.is_platform_owner);
    const hasCreativeCompanyLicense =
        isSuperPlatform ||
        (Array.isArray(company?.allowed_permissions) && company.allowed_permissions.includes('creative_agent'));
    const userCreativePerms = (profile?.permissions || {}) as Record<string, any>;
    const hasCreativeUserPerm =
        isSuperPlatform ||
        (userCreativePerms['creative_agent.view'] !== false &&
            (userCreativePerms['creative_agent.view'] === true ||
                userCreativePerms['creative_agent.generate'] === true ||
                userCreativePerms['creative_agent.publish'] === true ||
                userCreativePerms['creative_agent.admin'] === true));
    if (!isAgencyScoped && hasCreativeCompanyLicense && hasCreativeUserPerm) {
        navigation.push({
            id: 'creative-agent',
            name: 'Creative Agent',
            href: '/creative-agent',
            icon: Sparkles,
            current: location.pathname.startsWith('/creative-agent'),
        });
    }

    const configSubItemsRaw = [
        { name: t('sidebar.companyBrand'), href: '/company/branding', icon: Building, current: location.pathname === '/company/branding', permissionKey: 'branding' },
        { name: t('sidebar.integrations'), href: '/company/integrations', icon: Network, current: location.pathname.startsWith('/company/integrations'), permissionKey: 'branding' },
        { name: t('sidebar.workspaces'), href: '/company/workspaces', icon: Building2, current: location.pathname === '/company/workspaces', permissionKey: 'pipeline.admin' },
        { name: t('sidebar.clientPipeline'), href: '/admin/pipeline', icon: UserCheck, current: location.pathname === '/admin/pipeline', permissionKey: 'pipeline.admin' },
        { name: t('sidebar.productCatalog'), href: '/catalogo', icon: Package, current: location.pathname === '/catalogo', permissionKey: 'pricing' },
        { name: t('sidebar.financialManagement'), href: '/financial-rules', icon: CreditCard, current: location.pathname === '/financial-rules', permissionKey: 'financial_rules' },
        { name: t('sidebar.lossReasons'), href: '/loss-reasons', icon: XCircle, current: location.pathname === '/loss-reasons', permissionKey: 'loss_reasons' },
        { name: t('sidebar.industries'), href: '/industries', icon: Building2, current: location.pathname === '/industries', permissionKey: 'loss_reasons' },
        { name: 'Orígenes de Leads', href: '/lead-sources', icon: Radio, current: location.pathname === '/lead-sources', permissionKey: 'loss_reasons' },
        { name: t('sidebar.callBotAi'), href: '/admin/call-bot', icon: PhoneCall, current: location.pathname === '/admin/call-bot', permissionKey: 'pipeline.admin', proOnly: true },
    ];


    const configSubItems = isAgencyScoped
        ? []
        : configSubItemsRaw.filter(item => {
              // Ocultar módulos devOnly en producción
              if ((item as any).devOnly && !isCallBotEnabled) return false;
              // Ocultar módulos proOnly para empresas en trial
              if ((item as any).proOnly && trialDaysLeft !== null && profile?.role !== 'super_admin') return false;
              // Branding siempre visible para company_admin (necesitan cambiar nombre/logo)
              if (item.permissionKey === 'branding' && (profile?.role === 'company_admin' || profile?.role === 'super_admin')) return true;
              return canAccess(item.permissionKey!) || (isSuperOrAdmin && item.permissionKey === 'pipeline.admin');
          });


    if (profile?.role === 'super_admin') {
        navigation.push({ name: t('sidebar.observatory'), href: '/admin/observatory', icon: Sparkles, current: location.pathname.startsWith('/admin/observatory') });
        navigation.push({ name: t('sidebar.companies'), href: '/admin/companies', icon: Building, current: location.pathname.startsWith('/admin/companies') });
        navigation.push({ name: t('sidebar.saasPlans'), href: '/admin/plans', icon: Package, current: location.pathname.startsWith('/admin/plans') });
        navigation.push({ name: t('sidebar.saasBilling'), href: '/admin/billing', icon: CreditCard, current: location.pathname.startsWith('/admin/billing') });
        navigation.push({ name: t('sidebar.audit'), href: '/admin/audit-log', icon: ShieldCheck, current: location.pathname.startsWith('/admin/audit-log') });
    }

    if (profile?.role === 'super_admin' || profile?.role === 'company_admin') {
        navigation.push({
            id: 'team',
            name: t('sidebar.team'),
            href: '/company/team',
            icon: Users,
            current: location.pathname.startsWith('/company/team') || location.pathname.startsWith('/company/teams') || location.pathname.startsWith('/company/performance') || location.pathname.startsWith('/company/payroll') || location.pathname.startsWith('/company/training'),
            subItems: [
                { name: t('sidebar.members'), href: '/company/team', icon: UserCircle },
                { name: t('sidebar.structure'), href: '/company/teams', icon: Network },
                { name: t('sidebar.performance'), href: '/company/performance', icon: BarChart3 },
                { name: 'Overtime & Planilla', href: '/company/payroll', icon: Calculator },
                { name: 'Academia & Training', href: '/company/training', icon: GraduationCap },
            ]
        });
        navigation.push({ name: t('sidebar.permissions'), href: '/company/permissions', icon: ShieldCheck, current: location.pathname.startsWith('/company/permissions') });
    }

    const getRoleTitle = () => {
        if (isAgencyScoped) return 'Agencia Social Media';
        if (profile?.role === 'super_admin') return t('roles.superAdmin');
        if (profile?.role === 'company_admin') return t('roles.companyAdmin');
        if (profile?.role === 'collaborator') return t('roles.collaborator');
        return t('roles.user');
    };

    const effectiveCompanyIdForTheme = (profile?.role === 'super_admin' && simulatedCompanyId) 
        ? simulatedCompanyId 
        : profile?.company_id;
    const cachedThemeGlobal = effectiveCompanyIdForTheme ? localStorage.getItem(`sidebar_theme_${effectiveCompanyIdForTheme}`) : null;
    const themeKey = (company?.features as any)?.sidebar_theme || cachedThemeGlobal || 'slate';
    const theme = THEMES[themeKey] || THEMES.slate;
    const isLightTheme = themeKey === 'light_minimal' || 
                        themeKey === 'nordic_sand' || 
                        themeKey === 'mint_sage' || 
                        themeKey === 'lilac_mist' || 
                        themeKey === 'salesforce_light' || 
                        themeKey === 'pure_white';

    return (
        <div className={cn(
            "flex flex-col h-screen fixed left-0 top-0 z-50 transition-all duration-300 ease-in-out border-r group/sidebar",
            theme.bg,
            theme.border,
            isCollapsed ? "w-20 overflow-visible" : "w-64"
        )}>
            {/* Header / Brand */}
            <div className={cn("relative flex flex-col items-center justify-center min-h-[6.5rem] border-b px-4 py-2", theme.border, theme.headerBg)}>
                {window.location.hostname === 'localhost' && (
                    <div className="absolute top-2 px-2 py-0.5 bg-amber-500/10 border border-amber-500/20 rounded-md">
                        <p className="text-[8px] font-bold text-amber-500 uppercase tracking-widest flex items-center gap-1">
                            <span className="relative flex h-1.5 w-1.5">
                                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-amber-400 opacity-75"></span>
                                <span className="relative inline-flex rounded-full h-1.5 w-1.5 bg-amber-500"></span>
                            </span>
                            DEV
                        </p>
                    </div>
                )}
                {/* Toggle Button - Modern White Style */}
                <button
                    onClick={onToggle}
                    className={cn(
                        "absolute -right-3.5 top-10 flex h-7 w-7 items-center justify-center rounded-full border border-white/10 backdrop-blur-md shadow-[0_4px_20px_rgba(0,0,0,0.4)] transition-all duration-300 hover:border-blue-500/50 hover:shadow-[0_0_15px_rgba(59,130,246,0.4)] active:scale-95 group/toggle z-50",
                        theme.bg,
                        isCollapsed ? "rotate-180" : ""
                    )}
                >
                    <div className="relative flex items-center justify-center transition-transform duration-300 group-hover/toggle:scale-125">
                        <div className="absolute inset-0 bg-blue-500/20 blur-md rounded-full opacity-0 group-hover/toggle:opacity-100 transition-opacity" />
                        <ChevronLeft className="h-[18px] w-[18px] text-blue-400 group-hover:text-white transition-colors relative z-10" />
                    </div>
                </button>

                <div className={cn(
                    "w-full flex items-center h-14 overflow-hidden transition-all duration-300",
                    isCollapsed ? "justify-center" : "justify-center px-2"
                )}>
                    {company?.logo_url ? (
                        <img src={company.logo_url} alt={company.name} className={cn("max-h-full max-w-full object-contain transition-all", isCollapsed ? "scale-110" : "")} />
                    ) : company?.name ? (
                        <div className={cn(
                            "flex items-center gap-3 shrink-0 transition-all",
                            theme.logoText,
                            isCollapsed ? "justify-center" : "flex-col text-center"
                        )}>
                            <div className="w-11 h-11 rounded-2xl bg-gradient-to-br from-blue-600 to-indigo-700 flex items-center justify-center shrink-0 border border-blue-400/30 shadow-lg shadow-blue-900/20">
                                <Building2 className="w-6 h-6 text-white" />
                            </div>
                            {!isCollapsed && (
                                <div className="flex flex-col min-w-0 max-w-[180px]">
                                    <span className={cn("text-[13px] font-black tracking-tight uppercase truncate leading-tight", theme.logoText)}>
                                        {company.name}
                                    </span>
                                    <span className="text-[8px] font-black text-blue-400 uppercase tracking-[0.25em] mt-0.5 opacity-80">SaaS Business</span>
                                </div>
                            )}
                        </div>
                    ) : (
                        <div className="flex items-center gap-2 text-white/20 animate-pulse shrink-0">
                            <Building2 className="w-5 h-5" />
                            {!isCollapsed && <div className="h-4 w-24 bg-white/10 rounded" />}
                        </div>
                    )}
                </div>

                {!isCollapsed && (profile?.role === 'super_admin' || (profile as any)?.is_platform_owner === true || profile?.email?.toLowerCase() === 'jarias7604@gmail.com' || profile?.email?.toLowerCase() === 'jarias@ariasdefense.com') && (
                    <div className="mt-2 flex flex-col items-center gap-1.5 w-full">
                        <div className="flex flex-col items-center gap-1">
                            <div className="flex items-center gap-1.5">
                                <div className={cn("w-1.5 h-1.5 rounded-full animate-pulse", localStorage.getItem('simulated_role') ? "bg-amber-500" : "bg-blue-500")} />
                                <span className={cn(
                                    "text-[9px] font-black uppercase tracking-widest px-2.5 py-1 rounded-full border",
                                    localStorage.getItem('simulated_role')
                                        ? "text-amber-500 bg-amber-500/10 border-amber-500/20"
                                        : isLightTheme
                                            ? "text-slate-600 bg-slate-100 border-slate-200"
                                            : "text-gray-400 bg-gray-900/50 border-gray-800/10"
                                )}>
                                    {getRoleTitle()} {localStorage.getItem('simulated_role') && " (SIM)"}
                                </span>
                            </div>
                            {localStorage.getItem('simulated_role') && (
                                <button
                                    onClick={revertSimulation}
                                    className={cn(
                                        "text-[8px] font-black uppercase tracking-[0.2em] transition-all",
                                        isLightTheme ? "text-amber-600 hover:text-amber-700" : "text-amber-500/60 hover:text-amber-500"
                                    )}
                                >
                                    [ Revertir Maestro ]
                                </button>
                            )}
                        </div>

                        <div className="mt-2 w-full px-2">
                            <button
                                onClick={() => setDebugOpen(!debugOpen)}
                                className={cn(
                                    "w-full flex items-center justify-between p-1.5 rounded-lg border transition-colors group mb-2 focus:outline-none",
                                    isLightTheme
                                        ? 'bg-slate-100 border-slate-200/50 hover:bg-slate-200/80 text-slate-700'
                                        : 'bg-black/20 border-white/5 hover:bg-white/5 text-gray-400'
                                )}
                            >
                                <span className={cn("text-[9px] font-bold uppercase tracking-widest", isLightTheme ? 'text-slate-500 group-hover:text-slate-700' : 'text-gray-500 group-hover:text-gray-300')}>Debugger</span>
                                {debugOpen ? <ChevronDown className="w-3 h-3 text-gray-500" /> : <ChevronRight className="w-3 h-3 text-gray-500" />}
                            </button>

                            {debugOpen && (
                                <div className={cn(
                                    "mb-2 rounded-lg p-2 border animate-in fade-in slide-in-from-top-1 duration-200",
                                    isLightTheme
                                        ? 'bg-slate-50 border-slate-200 text-slate-600'
                                        : 'bg-black/20 border-white/5 text-gray-400'
                                )}>
                                    <div className="grid grid-cols-2 gap-1 text-[7px] font-mono">
                                        <span className="opacity-50">ROLE:</span>
                                        <span className="text-blue-500 truncate font-bold">{profile?.role}</span>
                                        <span className="opacity-50">COMP:</span>
                                        <span className="text-amber-600 truncate font-bold">{profile?.company_id?.substring(0, 8)}...</span>
                                        <span className="opacity-50">LS_R:</span>
                                        <span className="text-emerald-600 truncate font-bold">{localStorage.getItem('simulated_role') || 'none'}</span>
                                    </div>
                                    <div className="mt-2 border-t border-slate-200/50 pt-1">
                                        <p className="text-[6px] text-gray-500 uppercase tracking-tighter mb-0.5 font-black">Active Perms (Debug):</p>
                                        <div className="text-[6px] text-gray-600 font-mono leading-tight break-words">
                                            {Object.keys(profile?.permissions || {}).filter(k => profile?.permissions?.[k]).join(', ')}
                                        </div>
                                    </div>
                                </div>
                            )}

                            <select
                                className={cn(
                                    "w-full shadow-inner rounded-lg px-2 py-1.5 text-[10px] font-bold focus:ring-1 focus:ring-blue-500/50 outline-none transition-all cursor-pointer mb-1 border",
                                    isLightTheme
                                        ? 'bg-slate-100 border-slate-200 text-slate-700 hover:bg-slate-200/80'
                                        : 'bg-[#1e293b]/50 border-gray-800 text-gray-300 hover:bg-[#1e293b]'
                                )}
                                value={profile?.company_id || ''}
                                onChange={(e) => {
                                    setSimulatedCompanyId(e.target.value || null);
                                }}
                            >
                                <option value="">Contexto Global</option>
                                {companiesList.map(c => (
                                    <option key={c.id} value={c.id}>{c.name}</option>
                                ))}
                            </select>

                            <select
                                className={cn(
                                    "w-full shadow-inner rounded-lg px-2 py-1.5 text-[10px] font-bold focus:ring-1 focus:ring-blue-500/50 outline-none transition-all cursor-pointer border",
                                    isLightTheme
                                        ? 'bg-slate-100 border-slate-200 text-slate-700 hover:bg-slate-200/80'
                                        : 'bg-[#1e293b]/50 border-gray-800 text-gray-300 hover:bg-[#1e293b]'
                                )}
                                value={localStorage.getItem('simulated_role') || 'super_admin'}
                                onChange={(e) => setSimulatedRole(e.target.value as any)}
                            >
                                <option value="super_admin">Rol: Super Admin</option>
                                <option value="company_admin">Rol: Administrador Empr.</option>
                                <option value="collaborator">Rol: Agente de Ventas</option>
                            </select>
                        </div>
                    </div>
                )}
            </div>

            {/* Workspace Switcher */}
            {!isAgencyScoped && !isCollapsed && workspaces.length > 1 && (
                <div className={cn("px-4 py-3 border-b bg-black/10", theme.border)}>
                    <label className="block text-[8px] font-black text-gray-500 uppercase tracking-widest mb-1.5">
                        Workspace Activo
                    </label>
                    <div className="relative">
                        <select
                            className={cn(
                                "w-full border rounded-xl px-3 py-2 text-xs font-black focus:ring-2 focus:ring-blue-500/50 outline-none transition-all cursor-pointer appearance-none",
                                isLightTheme
                                    ? 'bg-slate-50 border-slate-200 text-slate-900 hover:bg-slate-100'
                                    : 'bg-[#1e293b]/70 border-gray-800 text-white hover:bg-[#1e293b]'
                            )}
                            value={profile?.company_id || ''}
                            onChange={(e) => {
                                const val = e.target.value;
                                if (val === profile?.company_id) return;
                                setSimulatedCompanyId(val || null);
                                window.dispatchEvent(new CustomEvent('company-changed', { detail: val }));
                                toast.success('Workspace cambiado correctamente');
                            }}
                        >
                            {workspaces.map(w => (
                                <option key={w.id} value={w.id} className={cn("font-bold py-2", isLightTheme ? 'bg-white text-slate-900' : 'bg-[#0f172a] text-white')}>
                                    {w.parent_company_id ? `🏢 ${w.name}` : `👑 ${w.name} (Principal)`}
                                </option>
                            ))}
                        </select>
                        <div className="pointer-events-none absolute inset-y-0 right-0 flex items-center px-3 text-gray-400">
                            <ChevronDown className="w-3.5 h-3.5" />
                        </div>
                    </div>
                </div>
            )}

            {/* Navigation */}
            <div className={cn(
                "flex-1 flex flex-col pt-6 px-3 custom-scrollbar",
                isCollapsed ? "overflow-visible" : "overflow-y-auto"
            )}>
                <nav className="flex-1 space-y-1.5 focus:outline-none">

                    {navigation.map((item) => (
                        <div key={item.name} className="space-y-1">
                            {item.subItems && !isCollapsed ? (
                                <>
                                    <button
                                        onClick={() => setOpenAccordion(openAccordion === item.id ? null : item.id!)}
                                        className={cn(
                                            item.current ? cn(theme.activeBg, theme.activeText, theme.activeShadow) : cn(theme.text, theme.bgHover, theme.textHover),
                                            'group flex items-center justify-between w-full rounded-xl transition-all duration-200 focus:outline-none p-3 px-4'
                                        )}
                                    >
                                        <div className="flex items-center">
                                            <item.icon className={cn(
                                                item.current ? theme.activeText : theme.text,
                                                "h-5 w-5 transition-colors shrink-0 mr-3"
                                            )} aria-hidden="true" />
                                            <span className="text-sm font-semibold tracking-wide truncate">{item.name}</span>
                                        </div>
                                        {openAccordion === item.id ? <ChevronDown className="h-4 w-4 opacity-50" /> : <ChevronRight className="h-4 w-4 opacity-50" />}
                                    </button>
                                    {openAccordion === item.id && (
                                    <div className={cn("ml-4 pl-4 border-l pt-1 space-y-1", theme.border === 'border-slate-100' || theme.border === 'border-slate-200' ? 'border-slate-200' : 'border-gray-800/50')}>
                                            {item.subItems.map((sub) => {
                                                const isActive = location.pathname === sub.href && !(sub as any).onClick;
                                                const baseClass = cn(
                                                    isActive ? theme.subActive : theme.subInactive,
                                                    'group flex items-center justify-between rounded-lg transition-all duration-200 px-3 py-2 text-xs font-bold w-full text-left'
                                                );
                                                const inner = (
                                                    <>
                                                        <div className="flex items-center">
                                                            <sub.icon className="h-4 w-4 mr-3 text-current shrink-0" />
                                                            <span className="truncate">{sub.name}</span>
                                                        </div>
                                                        {sub.badge != null && sub.badge > 0 && (
                                                            <span className="ml-2 shrink-0 bg-emerald-500 text-white text-[9px] font-black px-1.5 py-0.5 rounded-full min-w-[18px] text-center animate-pulse shadow-sm shadow-emerald-500/50">
                                                                {sub.badge}
                                                            </span>
                                                        )}
                                                    </>
                                                );
                                                return (sub as any).onClick ? (
                                                    <button key={sub.name} onClick={(sub as any).onClick} className={baseClass}>{inner}</button>
                                                ) : (
                                                    <Link key={sub.name} to={sub.href} className={baseClass}>{inner}</Link>
                                                );
                                            })}
                                        </div>
                                    )}
                                </>
                            ) : (
                                <Link
                                    to={item.href}
                                    onMouseEnter={(item as any).onHover}
                                    className={cn(
                                        item.current
                                            ? cn(theme.activeBg, theme.activeText, theme.activeShadow)
                                            : cn(theme.text, theme.bgHover, theme.textHover),
                                        'group flex items-center rounded-xl transition-all duration-200 focus:outline-none relative',
                                        isCollapsed ? "justify-center p-3" : "px-4 py-3"
                                    )}
                                >
                                    <item.icon className={cn(
                                        item.current ? theme.activeText : theme.text,
                                        "h-5 w-5 transition-colors shrink-0",
                                        !isCollapsed && "mr-3"
                                    )} aria-hidden="true" />

                                    {!isCollapsed ? (
                                        <span className="text-sm font-semibold tracking-wide truncate">{item.name}</span>
                                    ) : (
                                        /* Premium Dark Tooltip (Floating Label) */
                                        <div className={cn(
                                            "absolute left-full ml-4 px-3.5 py-2.5 backdrop-blur-xl text-[11px] font-bold rounded-xl shadow-[0_10px_30px_rgba(0,0,0,0.5)] opacity-0 group-hover:opacity-100 pointer-events-none transition-all duration-300 translate-x-[-12px] group-hover:translate-x-0 z-[100] whitespace-nowrap border ring-1 ring-white/5",
                                            isLightTheme
                                                ? 'bg-slate-900 text-white border-slate-800'
                                                : 'bg-[#0f172a]/95 text-white border-white/10'
                                        )}>
                                            <div className={cn(
                                                "absolute left-[-4px] top-1/2 -translate-y-1/2 w-2 h-2 rotate-45 border-l border-b",
                                                isLightTheme ? 'bg-slate-900 border-slate-800' : 'bg-[#0f172a] border-white/10'
                                            )} />
                                            <div className="flex items-center gap-2">
                                                <div className="w-1 h-1 rounded-full bg-blue-500 shadow-[0_0_8px_rgba(59,130,246,0.5)]" />
                                                {item.name}
                                            </div>
                                        </div>
                                    )}
                                </Link>
                            )}
                        </div>
                    ))}

                    {/* ACORDEON DE CONFIGURACI├ôN / FLYOUT */}
                    {configSubItems.length > 0 && (
                        <div className="group/config relative pt-2">
                            <button
                                onClick={() => !isCollapsed && setConfigOpen(!configOpen)}
                                className={cn(
                                    configPaths.some(path => location.pathname === path) ? cn(theme.activeBg, theme.activeText, theme.activeShadow) : cn(theme.text, theme.bgHover, theme.textHover),
                                    'group flex items-center justify-between w-full rounded-xl transition-all duration-200 outline-none p-3',
                                    !isCollapsed && "px-4"
                                )}
                            >
                                <div className="flex items-center">
                                    <Settings className={cn(
                                        configPaths.some(path => location.pathname === path) ? theme.activeText : theme.text,
                                        "h-5 w-5 transition-colors shrink-0",
                                        !isCollapsed && "mr-3"
                                    )} />
                                    {!isCollapsed && <span className="text-sm font-semibold">{t('sidebar.settings')}</span>}
                                </div>
                                {!isCollapsed && (configOpen ? <ChevronDown className="h-4 w-4 opacity-50" /> : <ChevronRight className="h-4 w-4 opacity-50" />)}
                            </button>

                            {/* Flyout Menu (Only when collapsed) */}
                            {isCollapsed ? (
                                <div className={cn(
                                    "absolute left-full bottom-0 ml-1 w-56 backdrop-blur-2xl rounded-2xl shadow-[0_20px_50px_rgba(0,0,0,0.5)] border opacity-0 group-hover/config:opacity-100 pointer-events-none group-hover/config:pointer-events-auto transition-all duration-300 translate-x-[-12px] group-hover/config:translate-x-0 z-[100] overflow-hidden mb-[-8px]",
                                    isLightTheme
                                        ? 'bg-slate-900 text-white border-slate-800'
                                        : 'bg-[#0f172a]/95 text-white border-white/10'
                                )}>
                                    {/* Invisible Hover Bridge */}
                                    <div className="absolute left-[-40px] top-[-100px] w-[40px] h-[300px]" />

                                    <div className="bg-gradient-to-r from-blue-600/20 to-indigo-600/20 px-4 py-3 border-b border-white/5">
                                        <div className="flex items-center gap-2">
                                            <div className="w-1.5 h-1.5 rounded-full bg-blue-500 animate-pulse" />
                                            <span className="text-[10px] font-black text-blue-400 uppercase tracking-[0.2em]">{t('sidebar.settings')}</span>
                                        </div>
                                    </div>
                                    <div className="p-2 space-y-1">
                                        {configSubItems.map((subItem) => (
                                            <Link
                                                key={subItem.name}
                                                to={subItem.href}
                                                className={cn(
                                                    subItem.current ? 'bg-blue-600 text-white shadow-lg shadow-blue-900/40' : 'text-gray-300 hover:bg-white/10 hover:text-white',
                                                    'flex items-center gap-3 px-4 py-3 rounded-xl transition-all duration-200 group/subitem'
                                                )}
                                            >
                                                <subItem.icon className={cn(
                                                    "h-4 w-4 shrink-0 transition-transform duration-300",
                                                    !subItem.current && "group-hover/subitem:scale-125 group-hover/subitem:text-blue-400"
                                                )} />
                                                <span className="text-[11px] font-bold truncate tracking-wide">{subItem.name}</span>
                                            </Link>
                                        ))}
                                    </div>
                                </div>
                            ) : (
                                /* Regular Accordion (When expanded) */
                                configOpen && (
                                    <div className={cn("ml-4 pl-4 border-l pt-1 space-y-1", theme.border === 'border-slate-100' || theme.border === 'border-slate-200' ? 'border-slate-200' : 'border-gray-800/50')}>
                                        {configSubItems.map((subItem) => (
                                            <Link
                                                key={subItem.name}
                                                to={subItem.href}
                                                className={cn(
                                                    subItem.current ? theme.subActive : theme.subInactive,
                                                    'group flex items-center rounded-lg transition-all duration-200 px-3 py-2 text-xs font-bold'
                                                )}
                                            >
                                                <subItem.icon className="h-4 w-4 mr-3 text-current shrink-0" />
                                                <span className="truncate">{subItem.name}</span>
                                            </Link>
                                        ))}
                                    </div>
                                )
                            )}
                        </div>
                    )}

                    {/* 🔒 Locked Pro Modules — only for trial company_admins */}
                    {trialDaysLeft !== null && !isCollapsed && profile?.role !== 'super_admin' && !(profile as any)?.is_platform_owner && (
                        <div className="mt-4 pt-3 border-t border-[#1e293b]/60">
                            <p className="px-4 mb-2 text-[9px] font-black text-gray-600 uppercase tracking-widest flex items-center gap-1.5">
                                <span>🔒</span> Módulos Pro
                            </p>
                            {[
                                { name: 'Marketing Hub', icon: Megaphone },
                                { name: 'Chat & Mensajes', icon: MessageSquare },
                                { name: 'AI Agents', icon: Bot },
                                { name: 'Social Media', icon: Globe },
                            ].map(item => (
                                <div
                                    key={item.name}
                                    title="Disponible en plan Pro"
                                    className="flex items-center px-4 py-2.5 rounded-xl text-gray-600 cursor-not-allowed select-none opacity-50"
                                >
                                    <item.icon className="h-5 w-5 mr-3 shrink-0" />
                                    <span className="text-sm font-semibold flex-1">{item.name}</span>
                                    <span className="text-[8px] font-black bg-amber-500/15 text-amber-500 border border-amber-500/25 px-1.5 py-0.5 rounded-full">
                                        PRO
                                    </span>
                                </div>
                            ))}
                        </div>
                    )}
                </nav>
            </div>

            {/* Trial Banner */}
            {trialDaysLeft !== null && !isCollapsed && profile?.role !== 'super_admin' && !(profile as any)?.is_platform_owner && (
                <div className="mx-3 mb-2 p-3 bg-gradient-to-br from-amber-500/10 to-orange-600/10 border border-amber-500/20 rounded-xl">
                    <div className="flex items-center gap-1.5 mb-1">
                        <span className="w-1.5 h-1.5 rounded-full bg-amber-500 animate-pulse inline-block" />
                        <span className="text-[9px] font-black text-amber-400 uppercase tracking-widest">Trial Activo</span>
                    </div>
                    <p className="text-[11px] text-gray-300 leading-snug">
                        {trialDaysLeft > 0
                            ? <><span className="text-amber-400 font-black">{trialDaysLeft} días</span> restantes de prueba</>  
                            : <span className="text-red-400 font-bold">Tu trial ha expirado</span>
                        }
                    </p>
                    <Link
                        to="/company/billing"
                        className="mt-2 flex items-center justify-center gap-1 bg-amber-500/20 hover:bg-amber-500/30 border border-amber-500/30 text-amber-400 hover:text-amber-300 text-[9px] font-black uppercase tracking-widest rounded-lg py-1.5 transition-all w-full"
                    >
                        Activar Plan Pro →
                    </Link>
                </div>
            )}

            {/* Footer */}
            <div className={cn("flex-shrink-0 flex border-t p-4 flex-col gap-3", theme.border, theme.headerBg)}>
                <div
                    className={cn(
                        "flex items-center w-full rounded-xl transition-all hover:bg-red-500/10 cursor-pointer group/logout relative",
                        isCollapsed
                            ? "justify-center p-3"
                            : isLightTheme
                                ? "p-3 bg-slate-100 border border-slate-200 shadow-inner"
                                : "p-3 bg-[#1e293b]/40 border border-gray-800/50 shadow-inner"
                    )}
                    onClick={signOut}
                >
                    <div className="flex items-center min-w-0">
                        <LogOut className={cn(
                            "h-5 w-5 transition-colors shrink-0",
                            isCollapsed
                                ? "text-gray-400 group-hover/logout:text-red-500"
                                : isLightTheme
                                    ? "text-slate-400 group-hover/logout:text-red-500"
                                    : "text-gray-500 group-hover/logout:text-red-400"
                        )} />
                        {!isCollapsed ? (
                            <div className="ml-3 min-w-0">
                                <p className={cn(
                                    "text-[11px] font-black truncate leading-none mb-1",
                                    isLightTheme ? "text-slate-800" : "text-gray-200"
                                )}>
                                    {company?.name || profile?.email?.split('@')[0]}
                                </p>
                                <p className={cn(
                                    "text-[9px] font-black uppercase tracking-widest transition-colors",
                                    isLightTheme
                                        ? "text-slate-400 group-hover/logout:text-red-500"
                                        : "text-gray-500 group-hover/logout:text-red-400/80"
                                )}>
                                    {t('sidebar.signOut')}
                                </p>
                            </div>
                        ) : (
                            /* Premium Dark Sign Out Tooltip */
                            <div className="absolute left-full ml-4 px-3.5 py-2.5 bg-red-600/95 backdrop-blur-xl text-white text-[11px] font-bold rounded-xl shadow-[0_10px_30px_rgba(220,38,38,0.3)] opacity-0 group-hover/logout:opacity-100 pointer-events-none transition-all duration-300 translate-x-[-12px] group-hover/logout:translate-x-0 z-[100] whitespace-nowrap border border-white/20">
                                <div className="absolute left-[-4px] top-1/2 -translate-y-1/2 w-2 h-2 bg-red-600 rotate-45 border-l border-b border-white/10" />
                                <div className="flex items-center gap-2">
                                    <LogOut className="w-3.5 h-3.5" />
                                    {t('sidebar.signOut')}
                                </div>
                            </div>
                        )}
                    </div>
                </div>
            </div>
        </div>
    );
}
