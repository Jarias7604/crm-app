import { useState, useRef, useEffect } from 'react';
import { HelpCircle, X } from 'lucide-react';

interface SecurityHelpTipProps {
  title: string;
  text: string;
  bullets?: string[];
  theme?: 'light' | 'dark';
  align?: 'left' | 'right' | 'center';
  className?: string;
}

/**
 * Reusable visual `?` help icon with click/hover popover.
 * Designed for SaaS clarity so every user and admin understands 2FA controls at a glance.
 */
export function SecurityHelpTip({
  title,
  text,
  bullets,
  theme = 'light',
  align = 'right',
  className = '',
}: SecurityHelpTipProps) {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const handleOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleEsc);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleEsc);
    };
  }, [open]);

  const alignClass =
    align === 'left'
      ? 'left-0'
      : align === 'center'
        ? 'left-1/2 -translate-x-1/2'
        : 'right-0';

  const triggerClass =
    theme === 'dark'
      ? 'text-slate-400 hover:text-blue-300 hover:bg-white/10 focus:ring-blue-400/40'
      : 'text-slate-400 hover:text-[#4449AA] hover:bg-indigo-50 focus:ring-[#4449AA]/30';

  const cardClass =
    theme === 'dark'
      ? 'bg-slate-900 border-slate-700 text-slate-200 shadow-2xl shadow-black/60'
      : 'bg-white border-slate-200 text-slate-700 shadow-xl shadow-slate-900/10';

  return (
    <div
      ref={containerRef}
      className={`relative inline-flex items-center ${className}`}
    >
      <button
        type="button"
        onClick={(e) => {
          e.preventDefault();
          e.stopPropagation();
          setOpen((v) => !v);
        }}
        aria-label={`Ayuda: ${title}`}
        aria-expanded={open}
        title={title}
        className={`w-5 h-5 rounded-full inline-flex items-center justify-center transition-colors focus:outline-none focus:ring-2 cursor-pointer ${triggerClass}`}
      >
        <HelpCircle className="w-3.5 h-3.5" />
      </button>

      {open && (
        <div
          role="dialog"
          aria-label={title}
          onClick={(e) => e.stopPropagation()}
          className={`absolute z-[450] top-[calc(100%+8px)] ${alignClass} w-72 max-w-[calc(100vw-32px)] rounded-2xl border p-3.5 text-left animate-in fade-in zoom-in-95 duration-150 ${cardClass}`}
        >
          <div className="flex items-start justify-between gap-2 mb-1.5">
            <p
              className={`text-[11px] font-black uppercase tracking-wide leading-snug ${
                theme === 'dark' ? 'text-blue-300' : 'text-[#4449AA]'
              }`}
            >
              {title}
            </p>
            <button
              type="button"
              onClick={() => setOpen(false)}
              aria-label="Cerrar ayuda"
              className={`p-0.5 rounded-lg transition-colors cursor-pointer ${
                theme === 'dark'
                  ? 'text-slate-400 hover:text-white hover:bg-white/10'
                  : 'text-slate-400 hover:text-slate-700 hover:bg-slate-100'
              }`}
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
          <p
            className={`text-[11px] leading-relaxed font-medium ${
              theme === 'dark' ? 'text-slate-300' : 'text-slate-600'
            }`}
          >
            {text}
          </p>
          {bullets && bullets.length > 0 && (
            <ul className="mt-2 space-y-1 border-t border-slate-200/20 pt-2">
              {bullets.map((b, idx) => (
                <li
                  key={idx}
                  className={`text-[10.5px] leading-snug flex items-start gap-1.5 ${
                    theme === 'dark' ? 'text-slate-300' : 'text-slate-600'
                  }`}
                >
                  <span
                    className={`mt-1 w-1.5 h-1.5 rounded-full shrink-0 ${
                      theme === 'dark' ? 'bg-blue-400' : 'bg-[#4449AA]'
                    }`}
                  />
                  <span>{b}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
