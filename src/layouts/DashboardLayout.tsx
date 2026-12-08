import { useState, useEffect } from 'react';
import { Outlet, useLocation } from 'react-router-dom';
import Sidebar from '../components/Sidebar';
import MobileNav from '../components/MobileNav';
import NotificationBell from '../components/NotificationBell';
import { LanguageSwitcher } from '../components/LanguageSwitcher';
import UserProfileModal from '../components/UserProfileModal';
import { cn } from '../lib/utils';
import { useAuth } from '../auth/AuthProvider';
import { useTranslation } from 'react-i18next';
import { UserCircle } from 'lucide-react';
import { useSessionTimeout } from '../hooks/useSessionTimeout';
import { useSocialAgencyAccess } from '../hooks/useSocialAgencyAccess';
import { isPathAllowedForAgency } from '../services/social/socialAgencyService';

export default function DashboardLayout() {
    const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
    const [profileOpen, setProfileOpen] = useState(false);
    const [mobileChatFullscreen, setMobileChatFullscreen] = useState(false);
    const { profile } = useAuth();
    const { access: agencyAccess, isAgencyScoped, isAdmin: isAgencyAdmin, loading: agencyLoading } = useSocialAgencyAccess();
    const { t, i18n } = useTranslation();
    const location = useLocation();

    useEffect(() => {
        if (!location.pathname.startsWith('/support/chat')) {
            setMobileChatFullscreen(false);
        }
    }, [location.pathname]);

    useEffect(() => {
        const handler = (e: Event) => {
            const detail = (e as CustomEvent<boolean>).detail;
            setMobileChatFullscreen(Boolean(detail));
        };
        window.addEventListener('arias:mobile-chat-open', handler);
        return () => window.removeEventListener('arias:mobile-chat-open', handler);
    }, []);

    // Check if we are in an immersive page (no global header or container padding/max-width)
    // NOTE: Only ChatHub needs the locked h-screen/overflow-hidden layout.
    // CotizacionDetalle has its own sticky header and needs free scroll — do NOT include it here.
    const isImmersiveView = location.pathname === '/marketing/chat' || location.pathname === '/support/chat';
    const isFocusedQuoteWizard =
        location.pathname.startsWith('/cotizaciones/nueva') ||
        /^\/cotizaciones\/[^/]+\/editar(\/|$)/.test(location.pathname);
    const isFullWidthView = location.pathname.startsWith('/marketing/campaign') || location.pathname.startsWith('/marketing/email');

    // Initialize session timeout
    useSessionTimeout();

    return (
        <div className="min-h-screen bg-[#F8F9FD] w-full max-w-full overflow-x-clip">
            {/* Desktop Sidebar - Hidden on mobile */}
            <div className="hidden md:block">
                <Sidebar isCollapsed={sidebarCollapsed} onToggle={() => setSidebarCollapsed(!sidebarCollapsed)} />
            </div>

            {/* Mobile Bottom Nav - Hidden on desktop */}
            <MobileNav />

            {/* Main Content Area */}
            {/* Dynamic padding based on sidebar state */}
            <div className={cn(
                "transition-all duration-300 ease-in-out flex flex-col w-full max-w-full overflow-x-clip",
                isImmersiveView
                    ? mobileChatFullscreen
                        ? "min-h-[100dvh] pb-0 lg:h-[100dvh] lg:overflow-hidden lg:pb-0"
                        : "min-h-[100dvh] pb-36 lg:h-[100dvh] lg:overflow-hidden lg:pb-0"
                    : isFocusedQuoteWizard
                        ? "min-h-screen pb-0 md:pb-0"
                        : "min-h-screen pb-[calc(10rem+env(safe-area-inset-bottom))] md:pb-0",
                sidebarCollapsed ? "md:pl-20" : "md:pl-64"
            )}>
                {/* Optimized Global Header - Hidden on Quote Detail & Chat for immersion */}
                {!isImmersiveView && (
                    <header className={cn(
                        "w-full pt-3 pb-4 overflow-x-hidden",
                        isFullWidthView ? "px-2.5 md:px-5" : "px-3 sm:px-4 md:px-8"
                    )}>
                        <div className={cn(
                            "flex items-center justify-between",
                            isFullWidthView ? "w-full" : "max-w-[1580px] mx-auto"
                        )}>
                            <div className="flex flex-col items-start gap-0 group cursor-default">
                                <h2 className="text-[13px] md:text-[14px] font-black text-gray-800 tracking-tight flex items-center gap-1.5 transition-all group-hover:text-indigo-600">
                                    {t('common.greeting', {
                                        name:
                                            profile?.full_name &&
                                            !/simulaci[oó]n|platform\s*owner/i.test(profile.full_name)
                                                ? profile.full_name.split(' ')[0]
                                                : (profile?.email ? profile.email.split('@')[0] : t('roles.user')),
                                    })}
                                    <span className="animate-bounce text-[12px]">✨</span>
                                </h2>
                                <p className="text-[8px] font-black text-gray-400 uppercase tracking-[0.25em] opacity-70 group-hover:opacity-100 transition-opacity">
                                    {new Date().toLocaleDateString(i18n.language?.startsWith('es') ? 'es-ES' : 'en-US', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}
                                </p>
                            </div>
                            {/* Role badge + Notification Bell + Profile */}
                            <div className="flex items-center gap-2">
                                {isAgencyScoped ? (
                                    <span className="hidden sm:inline-flex items-center px-2.5 py-1 rounded-full text-[10px] font-black uppercase tracking-widest bg-indigo-100 text-indigo-800 border border-indigo-200">
                                        Agencia
                                    </span>
                                ) : profile?.role ? (
                                    <span className={`hidden sm:inline-flex items-center px-2.5 py-1 rounded-full text-[10px] font-black uppercase tracking-widest ${
                                        profile.role === 'super_admin'
                                            ? 'bg-purple-100 text-purple-700 border border-purple-200'
                                            : profile.role === 'company_admin'
                                            ? 'bg-blue-100 text-blue-700 border border-blue-200'
                                            : 'bg-gray-100 text-gray-600 border border-gray-200'
                                    }`}>
                                        {profile.role === 'super_admin' ? t('roles.superAdmin')
                                            : profile.role === 'company_admin' ? t('roles.companyAdmin')
                                            : t('roles.collaborator')}
                                    </span>
                                ) : null}
                                <LanguageSwitcher />
                                {!isAgencyScoped && <NotificationBell />}
                                <button
                                    onClick={() => setProfileOpen(v => !v)}
                                    className="flex items-center justify-center w-9 h-9 rounded-xl hover:bg-gray-100 text-gray-500 hover:text-[#4449AA] transition-all"
                                    title="Mi perfil"
                                >
                                    <UserCircle className="w-5 h-5" />
                                </button>
                                <UserProfileModal isOpen={profileOpen} onClose={() => setProfileOpen(false)} />
                            </div>

                        </div>
                    </header>
                )}

                {/* Main Content Area - Clean separation */}
                <main className={cn(
                    "w-full max-w-full overflow-x-hidden transition-all",
                    isImmersiveView
                        ? "flex-1 overflow-hidden flex flex-col pt-0 px-0 pb-0"
                        : isFullWidthView
                            ? "flex-1 pb-6 w-full px-2 md:px-4"
                            : "flex-1 pb-8 max-w-[1580px] mx-auto px-2 sm:px-4 md:px-8"
                )}>
                    {(!isAgencyAdmin && agencyLoading) ||
                    (isAgencyScoped && !isPathAllowedForAgency(location.pathname, agencyAccess)) ? (
                        <div className="flex items-center justify-center min-h-[60vh]">
                            <div className="animate-spin rounded-full h-7 w-7 border-b-2 border-indigo-600" />
                        </div>
                    ) : (
                        <Outlet />
                    )}
                </main>
            </div>
        </div>
    );
}
