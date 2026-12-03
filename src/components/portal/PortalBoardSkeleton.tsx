import { Loader2 } from 'lucide-react';

interface PortalBoardSkeletonProps {
    portalName?: string | null;
    softwareName?: string | null;
}

/**
 * Shared seamless loading shell for the external Client Requests Portal.
 * Used both as the RouteSuspenseFallback (while the portal chunk downloads)
 * and during `restoring_session` (while the stored OTP session token hydrates)
 * so pressing F5 produces zero login flash, zero CRM sidebar flash, and zero layout jump.
 */
export function PortalBoardSkeleton({ portalName, softwareName }: PortalBoardSkeletonProps) {
    return (
        <div className="min-h-screen bg-[#F1F4F9] text-slate-900">
            <header className="sticky top-0 z-30 bg-gradient-to-r from-[#0B1120] via-[#131C3A] to-[#1E1B4B] text-white border-b border-white/10 shadow-[0_4px_20px_rgba(11,17,32,0.16)]">
                <div className="h-[2px] w-full bg-gradient-to-r from-indigo-500 via-violet-500 to-indigo-400/80" />
                <div className="max-w-6xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
                    <div className="flex items-center gap-3 min-w-0">
                        <div className="w-9 h-9 rounded-xl bg-white/10 ring-1 ring-inset ring-white/15 text-white flex items-center justify-center font-bold text-xs tracking-tight shrink-0">
                            {portalName ? (
                                portalName.slice(0, 2).toUpperCase()
                            ) : (
                                <Loader2 className="w-4 h-4 animate-spin text-indigo-300" />
                            )}
                        </div>
                        <div className="min-w-0">
                            {portalName ? (
                                <>
                                    <div className="flex items-center gap-2">
                                        <span className="text-sm sm:text-[15px] font-bold text-white truncate tracking-tight">
                                            {portalName}
                                        </span>
                                        {softwareName && (
                                            <span className="hidden sm:inline-flex px-2 py-0.5 rounded-md bg-indigo-400/15 border border-indigo-300/25 text-indigo-200 text-[10px] font-semibold tracking-wide">
                                                {softwareName}
                                            </span>
                                        )}
                                    </div>
                                    <div className="h-2.5 w-32 rounded-full bg-white/15 animate-pulse mt-1" />
                                </>
                            ) : (
                                <div className="space-y-1.5">
                                    <div className="h-3.5 w-28 rounded-full bg-white/15 animate-pulse" />
                                    <div className="h-2.5 w-36 rounded-full bg-white/10 animate-pulse" />
                                </div>
                            )}
                        </div>
                    </div>
                    <div className="flex items-center gap-2">
                        <div className="h-9 w-24 rounded-xl bg-white/10 animate-pulse hidden sm:block" />
                        <div className="h-9 w-32 rounded-xl bg-indigo-500/40 animate-pulse" />
                    </div>
                </div>
            </header>

            <main className="max-w-6xl mx-auto px-4 sm:px-6 py-5 sm:py-6 space-y-5">
                <div className="bg-white border border-slate-200/80 rounded-2xl shadow-[0_2px_10px_rgba(15,23,42,0.04)] overflow-hidden">
                    <div className="px-4 sm:px-5 py-3.5 flex flex-col md:flex-row md:items-center justify-between gap-2.5 border-b border-slate-100">
                        <div className="h-3.5 w-72 max-w-full rounded-full bg-slate-200/80 animate-pulse" />
                        <div className="flex items-center gap-2">
                            <div className="h-6 w-20 rounded-lg bg-slate-100 animate-pulse" />
                            <div className="h-6 w-20 rounded-lg bg-slate-100 animate-pulse" />
                            <div className="h-6 w-24 rounded-lg bg-slate-100 animate-pulse" />
                        </div>
                    </div>
                    <div className="px-4 sm:px-5 py-3 bg-slate-50/50 flex items-center justify-between gap-3">
                        <div className="h-8 w-44 rounded-xl bg-slate-200/70 animate-pulse" />
                        <div className="h-8 w-52 rounded-xl bg-slate-200/60 animate-pulse hidden sm:block" />
                    </div>
                </div>

                <div className="bg-white border border-slate-200/80 rounded-2xl shadow-[0_2px_10px_rgba(15,23,42,0.04)] overflow-hidden">
                    <div className="px-5 py-3 border-b border-slate-100 flex items-center justify-between">
                        <div className="h-3 w-40 rounded-full bg-slate-200/80 animate-pulse" />
                        <div className="h-3 w-28 rounded-full bg-slate-100 animate-pulse" />
                    </div>
                    {[1, 2, 3, 4].map(idx => (
                        <div
                            key={idx}
                            className="px-5 py-4 border-b border-slate-100 last:border-0 flex items-center justify-between gap-4"
                        >
                            <div className="flex items-center gap-3 flex-1 min-w-0">
                                <div className="w-7 h-7 rounded-lg bg-slate-100 animate-pulse shrink-0" />
                                <div className="space-y-2 flex-1 min-w-0">
                                    <div className="h-2.5 w-28 rounded-full bg-slate-100 animate-pulse" />
                                    <div
                                        className="h-3.5 rounded-full bg-slate-200/80 animate-pulse"
                                        style={{ width: `${55 + ((idx * 13) % 30)}%` }}
                                    />
                                </div>
                            </div>
                            <div className="h-6 w-24 rounded-full bg-slate-100 animate-pulse shrink-0" />
                        </div>
                    ))}
                </div>
            </main>
        </div>
    );
}
