import { useState, useRef, useEffect, useCallback } from 'react';
import { createPortal } from 'react-dom';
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
 * Reusable visual `?` help icon with click popover rendered via React Portal.
 * Immune to parent overflow-hidden / modal scroll clipping and auto-clamped inside viewport.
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
  const [pos, setPos] = useState<{ top: number; left: number; placeAbove: boolean } | null>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const popoverRef = useRef<HTMLDivElement>(null);

  const computePosition = useCallback(() => {
    if (!triggerRef.current) return;
    const rect = triggerRef.current.getBoundingClientRect();
    const popoverWidth = Math.min(288, window.innerWidth - 24);
    const estimatedHeight = 165 + (bullets ? bullets.length * 24 : 0);

    let left: number;
    if (align === 'left') {
      left = rect.left;
    } else if (align === 'center') {
      left = rect.left + rect.width / 2 - popoverWidth / 2;
    } else {
      left = rect.right - popoverWidth;
    }

    // Clamp cleanly inside horizontal viewport bounds
    left = Math.max(12, Math.min(left, window.innerWidth - popoverWidth - 12));

    const spaceBelow = window.innerHeight - rect.bottom - 12;
    const placeAbove = spaceBelow < estimatedHeight && rect.top > estimatedHeight;
    const top = placeAbove ? rect.top - 8 : rect.bottom + 8;

    setPos({ top, left, placeAbove });
  }, [align, bullets]);

  useEffect(() => {
    if (!open) return;
    computePosition();

    const handleOutside = (e: MouseEvent) => {
      const target = e.target as Node;
      if (
        triggerRef.current && !triggerRef.current.contains(target) &&
        popoverRef.current && !popoverRef.current.contains(target)
      ) {
        setOpen(false);
      }
    };
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    const handleReposition = () => computePosition();

    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleEsc);
    window.addEventListener('resize', handleReposition);
    window.addEventListener('scroll', handleReposition, true);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleEsc);
      window.removeEventListener('resize', handleReposition);
      window.removeEventListener('scroll', handleReposition, true);
    };
  }, [open, computePosition]);

  const triggerClass =
    theme === 'dark'
      ? 'text-slate-400 hover:text-blue-300 hover:bg-white/10 focus:ring-blue-400/40'
      : 'text-slate-400 hover:text-[#4449AA] hover:bg-indigo-50 focus:ring-[#4449AA]/30';

  const cardClass =
    theme === 'dark'
      ? 'bg-slate-900 border-slate-700 text-slate-200 shadow-2xl shadow-black/60'
      : 'bg-white border-slate-200 text-slate-700 shadow-xl shadow-slate-900/15';

  const popoverNode =
    open && pos && typeof document !== 'undefined'
      ? createPortal(
          <div
            ref={popoverRef}
            role="dialog"
            aria-label={title}
            onClick={(e) => e.stopPropagation()}
            style={{
              position: 'fixed',
              top: pos.top,
              left: pos.left,
              transform: pos.placeAbove ? 'translateY(-100%)' : undefined,
              width: 'min(18rem, calc(100vw - 24px))',
              zIndex: 9999,
            }}
            className={`rounded-2xl border p-3.5 text-left animate-in fade-in zoom-in-95 duration-150 ${cardClass}`}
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
                className={`p-0.5 rounded-lg transition-colors cursor-pointer shrink-0 ${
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
              <ul className="mt-2 space-y-1 border-t border-slate-200/40 pt-2">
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
          </div>,
          document.body
        )
      : null;

  return (
    <span className={`relative inline-flex items-center align-middle ${className}`}>
      <button
        ref={triggerRef}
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
      {popoverNode}
    </span>
  );
}
