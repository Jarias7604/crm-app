import { useEffect, useRef, useState } from 'react';
import { HelpCircle } from 'lucide-react';

interface InfoHintProps {
    text: string;
    align?: 'left' | 'right' | 'center';
}

export function InfoHint({ text, align = 'left' }: InfoHintProps) {
    const [open, setOpen] = useState(false);
    const wrapRef = useRef<HTMLSpanElement | null>(null);

    useEffect(() => {
        if (!open) return;
        const onDocClick = (e: MouseEvent) => {
            if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) {
                setOpen(false);
            }
        };
        document.addEventListener('mousedown', onDocClick);
        return () => document.removeEventListener('mousedown', onDocClick);
    }, [open]);

    const alignCls =
        align === 'right'
            ? 'right-0'
            : align === 'center'
            ? 'left-1/2 -translate-x-1/2'
            : 'left-0';

    return (
        <span
            ref={wrapRef}
            className="relative inline-flex items-center align-middle"
            onMouseEnter={() => setOpen(true)}
            onMouseLeave={() => setOpen(false)}
        >
            <button
                type="button"
                onClick={(e) => {
                    e.stopPropagation();
                    setOpen((prev) => !prev);
                }}
                aria-label="¿Qué significa esto?"
                className="inline-flex items-center justify-center rounded-full p-0.5 text-slate-400 hover:text-[#1D4ED8] focus:outline-none transition"
            >
                <HelpCircle className="w-3.5 h-3.5" />
            </button>
            {open && (
                <span
                    role="tooltip"
                    className={`absolute top-full mt-1.5 ${alignCls} z-30 w-64 sm:w-72 rounded-xl bg-slate-900 px-3 py-2.5 text-[11px] font-normal leading-relaxed text-slate-100 shadow-lg pointer-events-none whitespace-normal text-left`}
                >
                    {text}
                </span>
            )}
        </span>
    );
}
