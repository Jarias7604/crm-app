import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Check, ChevronDown, Search } from 'lucide-react';

export interface ModernSelectOption {
    value: string;
    label: string;
    subtitle?: string;
    badge?: string;
    badgeTone?: 'blue' | 'emerald' | 'amber' | 'rose' | 'slate';
    dotClass?: string;
    disabled?: boolean;
}

interface ModernSelectProps {
    value: string;
    onChange: (value: string) => void;
    options: ModernSelectOption[];
    placeholder?: string;
    disabled?: boolean;
    loading?: boolean;
    searchable?: boolean;
    searchPlaceholder?: string;
    leadingIcon?: React.ReactNode;
    size?: 'sm' | 'md';
    align?: 'left' | 'right';
    className?: string;
    menuClassName?: string;
    ariaLabel?: string;
    testId?: string;
}

const BADGE_STYLES: Record<NonNullable<ModernSelectOption['badgeTone']>, string> = {
    blue: 'bg-blue-50 text-[#1D4ED8] border-blue-200/80',
    emerald: 'bg-emerald-50 text-emerald-700 border-emerald-200/80',
    amber: 'bg-amber-50 text-amber-800 border-amber-200/80',
    rose: 'bg-rose-50 text-rose-700 border-rose-200/80',
    slate: 'bg-slate-100 text-slate-600 border-slate-200/80',
};

export function ModernSelect({
    value,
    onChange,
    options,
    placeholder = 'Seleccionar…',
    disabled = false,
    loading = false,
    searchable,
    searchPlaceholder = 'Buscar…',
    leadingIcon,
    size = 'md',
    align = 'left',
    className = '',
    menuClassName = '',
    ariaLabel,
    testId,
}: ModernSelectProps) {
    const [open, setOpen] = useState(false);
    const [query, setQuery] = useState('');
    const [openUp, setOpenUp] = useState(false);
    const containerRef = useRef<HTMLDivElement>(null);
    const searchInputRef = useRef<HTMLInputElement>(null);

    const selected = useMemo(
        () => options.find((o) => o.value === value) || null,
        [options, value],
    );

    const showSearch = searchable ?? options.length >= 8;

    const filteredOptions = useMemo(() => {
        const q = query.trim().toLowerCase();
        if (!q) return options;
        return options.filter(
            (o) =>
                o.label.toLowerCase().includes(q) ||
                (o.subtitle && o.subtitle.toLowerCase().includes(q)) ||
                (o.badge && o.badge.toLowerCase().includes(q)),
        );
    }, [options, query]);

    useEffect(() => {
        if (!open) {
            setQuery('');
            return;
        }
        if (containerRef.current) {
            const rect = containerRef.current.getBoundingClientRect();
            const spaceBelow = window.innerHeight - rect.bottom;
            setOpenUp(spaceBelow < 240 && rect.top > 240);
        }
        if (showSearch) {
            setTimeout(() => searchInputRef.current?.focus(), 20);
        }

        const handleOutside = (e: MouseEvent) => {
            if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
                setOpen(false);
            }
        };
        const handleKey = (e: KeyboardEvent) => {
            if (e.key === 'Escape') setOpen(false);
        };
        document.addEventListener('mousedown', handleOutside);
        document.addEventListener('keydown', handleKey);
        return () => {
            document.removeEventListener('mousedown', handleOutside);
            document.removeEventListener('keydown', handleKey);
        };
    }, [open, showSearch]);

    const triggerPad =
        size === 'sm'
            ? 'px-2.5 py-1.5 text-[11.5px] rounded-xl min-h-[32px]'
            : 'px-3 py-2 text-xs rounded-xl min-h-[38px]';

    return (
        <div ref={containerRef} className={`relative ${className}`}>
            <button
                type="button"
                disabled={disabled}
                aria-label={ariaLabel}
                aria-haspopup="listbox"
                aria-expanded={open}
                data-testid={testId}
                onClick={() => !disabled && setOpen((v) => !v)}
                className={`w-full inline-flex items-center justify-between gap-2 border bg-white text-left font-medium transition-all outline-none ${triggerPad} ${
                    disabled
                        ? 'opacity-60 cursor-not-allowed border-slate-200 bg-slate-50 text-slate-400'
                        : open
                          ? 'border-[#1D4ED8] ring-2 ring-[#1D4ED8]/15 text-slate-900 shadow-xs cursor-pointer'
                          : 'border-slate-200/90 hover:border-slate-300 hover:bg-slate-50/40 text-slate-800 shadow-[0_1px_2px_rgba(15,23,42,0.03)] cursor-pointer'
                }`}
            >
                <span className="flex items-center gap-2 min-w-0 flex-1">
                    {leadingIcon && <span className="shrink-0 text-slate-400 flex items-center">{leadingIcon}</span>}
                    {selected?.dotClass && (
                        <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${selected.dotClass}`} />
                    )}
                    <span className={`truncate ${selected ? 'text-slate-900 font-semibold' : 'text-slate-400'}`}>
                        {loading ? 'Cargando…' : selected ? selected.label : placeholder}
                    </span>
                    {selected?.badge && (
                        <span
                            className={`shrink-0 px-1.5 py-0.5 rounded-md border text-[9.5px] font-bold leading-none ${
                                BADGE_STYLES[selected.badgeTone || 'slate']
                            }`}
                        >
                            {selected.badge}
                        </span>
                    )}
                </span>
                <ChevronDown
                    className={`w-3.5 h-3.5 text-slate-400 shrink-0 transition-transform duration-150 ${
                        open ? 'rotate-180 text-[#1D4ED8]' : ''
                    }`}
                />
            </button>

            {open && (
                <div
                    role="listbox"
                    className={`absolute z-[80] min-w-full w-max max-w-[min(360px,calc(100vw-2rem))] rounded-xl border border-slate-200/90 bg-white shadow-[0_16px_40px_rgba(15,23,42,0.14)] overflow-hidden ${
                        openUp ? 'bottom-full mb-1.5' : 'top-full mt-1.5'
                    } ${align === 'right' ? 'right-0' : 'left-0'} ${menuClassName}`}
                >
                    {showSearch && (
                        <div className="p-2 border-b border-slate-100 bg-slate-50/60">
                            <div className="relative">
                                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                                <input
                                    ref={searchInputRef}
                                    type="text"
                                    value={query}
                                    onChange={(e) => setQuery(e.target.value)}
                                    placeholder={searchPlaceholder}
                                    className="w-full pl-8 pr-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-[11.5px] text-slate-800 placeholder:text-slate-400 focus:outline-none focus:border-[#1D4ED8]"
                                />
                            </div>
                        </div>
                    )}

                    <div className="max-h-60 overflow-y-auto p-1">
                        {filteredOptions.length === 0 ? (
                            <div className="px-3 py-4 text-center text-[11px] text-slate-400">
                                Sin opciones disponibles
                            </div>
                        ) : (
                            filteredOptions.map((opt) => {
                                const isActive = opt.value === value;
                                return (
                                    <button
                                        key={opt.value}
                                        type="button"
                                        role="option"
                                        aria-selected={isActive}
                                        disabled={opt.disabled}
                                        onClick={() => {
                                            if (opt.disabled) return;
                                            onChange(opt.value);
                                            setOpen(false);
                                        }}
                                        className={`w-full px-2.5 py-2 rounded-lg text-left transition flex items-start justify-between gap-2.5 ${
                                            opt.disabled
                                                ? 'opacity-45 cursor-not-allowed text-slate-400'
                                                : isActive
                                                  ? 'bg-[#EFF6FF] text-[#1D4ED8] cursor-pointer'
                                                  : 'text-slate-700 hover:bg-slate-50 cursor-pointer'
                                        }`}
                                    >
                                        <div className="min-w-0 flex-1">
                                            <div className="flex items-center gap-1.5">
                                                {opt.dotClass && (
                                                    <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${opt.dotClass}`} />
                                                )}
                                                <span
                                                    className={`text-[11.5px] leading-snug truncate ${
                                                        isActive ? 'font-bold text-[#1D4ED8]' : 'font-semibold text-slate-800'
                                                    }`}
                                                >
                                                    {opt.label}
                                                </span>
                                                {opt.badge && (
                                                    <span
                                                        className={`shrink-0 px-1.5 py-0.5 rounded-md border text-[9px] font-bold leading-none ${
                                                            BADGE_STYLES[opt.badgeTone || 'slate']
                                                        }`}
                                                    >
                                                        {opt.badge}
                                                    </span>
                                                )}
                                            </div>
                                            {opt.subtitle && (
                                                <div className="text-[10.5px] text-slate-500 mt-0.5 truncate">
                                                    {opt.subtitle}
                                                </div>
                                            )}
                                        </div>
                                        <span className="w-4 h-4 flex items-center justify-center shrink-0 mt-0.5">
                                            {isActive && <Check className="w-3.5 h-3.5 text-[#1D4ED8] stroke-[2.5]" />}
                                        </span>
                                    </button>
                                );
                            })
                        )}
                    </div>
                </div>
            )}
        </div>
    );
}
