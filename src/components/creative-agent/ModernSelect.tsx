import React, { useEffect, useRef, useState } from 'react';
import { Check, ChevronDown } from 'lucide-react';

export interface ModernSelectOption {
  value: string;
  label: string;
  subtitle?: string;
  badge?: string;
  badgeTone?: 'sky' | 'purple' | 'emerald' | 'slate';
  swatchColor?: string;
  recommended?: boolean;
}

interface ModernSelectProps {
  value: string;
  onChange: (value: string) => void;
  options: ModernSelectOption[];
  disabled?: boolean;
  placeholder?: string;
  accent?: 'blue' | 'purple' | 'emerald';
  size?: 'sm' | 'md';
  dropUp?: boolean;
  hideTriggerBadge?: boolean;
  menuMinWidthClass?: string;
  menuAlignRight?: boolean;
  testId?: string;
  className?: string;
  ariaLabel?: string;
}

const BADGE_CLASS: Record<NonNullable<ModernSelectOption['badgeTone']>, string> = {
  sky: 'bg-[#0176D3] text-white',
  purple: 'bg-purple-600 text-white',
  emerald: 'bg-emerald-600 text-white',
  slate: 'bg-slate-100 text-slate-600 border border-slate-200',
};

export const ModernSelect: React.FC<ModernSelectProps> = ({
  value,
  onChange,
  options,
  disabled = false,
  placeholder = 'Seleccionar…',
  accent = 'blue',
  size = 'md',
  dropUp = false,
  hideTriggerBadge = false,
  menuMinWidthClass = '',
  menuAlignRight = false,
  testId,
  className = '',
  ariaLabel,
}) => {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement | null>(null);
  const selected = options.find((o) => o.value === value) || options[0] || null;

  useEffect(() => {
    if (!open) return;
    const onOutside = (ev: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(ev.target as Node)) {
        setOpen(false);
      }
    };
    const onKey = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onOutside);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onOutside);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const borderActive =
    accent === 'purple'
      ? open
        ? 'border-purple-500 ring-2 ring-purple-500/20'
        : 'border-purple-200 hover:border-purple-400'
      : accent === 'emerald'
        ? open
          ? 'border-emerald-500 ring-2 ring-emerald-500/20'
          : 'border-emerald-200 hover:border-emerald-400'
        : open
          ? 'border-[#0176D3] ring-2 ring-[#0176D3]/20'
          : 'border-slate-200 hover:border-[#0176D3]/60';

  const triggerHeight = size === 'sm' ? 'min-h-[32px] py-1 px-2.5 text-[11px]' : 'min-h-[38px] py-1.5 px-3 text-xs';
  const activeBadgeText = selected?.badge || (selected?.recommended ? 'Recomendada' : undefined);
  const activeBadgeTone: NonNullable<ModernSelectOption['badgeTone']> =
    selected?.badgeTone || (selected?.recommended ? 'sky' : 'slate');

  return (
    <div ref={rootRef} className={`relative ${className}`} data-testid={testId}>
      <button
        type="button"
        disabled={disabled}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={ariaLabel}
        onClick={() => !disabled && setOpen((v) => !v)}
        className={`w-full rounded-xl border bg-white text-left flex items-center justify-between gap-2 transition shadow-2xs cursor-pointer disabled:opacity-55 disabled:cursor-not-allowed ${triggerHeight} ${borderActive}`}
      >
        <div className="flex items-center gap-2 min-w-0 flex-1">
          {selected?.swatchColor && (
            <span
              className="w-3 h-3 rounded-full shrink-0 ring-1 ring-black/10"
              style={{ backgroundColor: selected.swatchColor }}
            />
          )}
          <span className="font-semibold text-slate-800 truncate">
            {selected ? selected.label : placeholder}
          </span>
          {activeBadgeText && !hideTriggerBadge && (
            <span
              className={`shrink-0 px-2 py-0.5 rounded-full text-[9px] font-bold leading-none ${BADGE_CLASS[activeBadgeTone]}`}
            >
              {activeBadgeText}
            </span>
          )}
        </div>
        <ChevronDown
          className={`w-3.5 h-3.5 text-slate-400 shrink-0 transition-transform duration-150 ${
            open ? 'rotate-180 text-[#0176D3]' : ''
          }`}
        />
      </button>

      {open && (
        <div
          role="listbox"
          className={`absolute ${menuAlignRight ? 'right-0' : 'left-0'} ${menuMinWidthClass || 'right-0'} z-50 rounded-xl border border-slate-200/95 bg-white shadow-xl shadow-slate-900/12 py-1 max-h-64 overflow-y-auto ${
            dropUp ? 'bottom-full mb-1.5' : 'top-full mt-1.5'
          }`}
        >
          {options.map((opt) => {
            const isSelected = opt.value === value;
            const badgeText = opt.badge || (opt.recommended ? 'Recomendada' : undefined);
            const badgeTone: NonNullable<ModernSelectOption['badgeTone']> =
              opt.badgeTone || (opt.recommended ? 'sky' : 'slate');
            return (
              <button
                key={opt.value}
                type="button"
                role="option"
                aria-selected={isSelected}
                onClick={() => {
                  onChange(opt.value);
                  setOpen(false);
                }}
                className={`w-full px-3 py-2 text-left flex items-start justify-between gap-2 transition cursor-pointer ${
                  isSelected
                    ? accent === 'purple'
                      ? 'bg-purple-50/90 text-purple-950'
                      : 'bg-[#EEF5FC] text-[#032D60]'
                    : 'text-slate-700 hover:bg-slate-50'
                }`}
              >
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    {opt.swatchColor && (
                      <span
                        className="w-2.5 h-2.5 rounded-full shrink-0 ring-1 ring-black/10"
                        style={{ backgroundColor: opt.swatchColor }}
                      />
                    )}
                    <span className={`text-[11.5px] leading-snug ${isSelected ? 'font-bold' : 'font-semibold'}`}>
                      {opt.label}
                    </span>
                    {badgeText && (
                      <span
                        className={`px-2 py-0.5 rounded-full text-[9px] font-bold leading-none ${BADGE_CLASS[badgeTone]}`}
                      >
                        {badgeText}
                      </span>
                    )}
                  </div>
                  {opt.subtitle && (
                    <p className="text-[10px] text-slate-500 mt-0.5 leading-snug">{opt.subtitle}</p>
                  )}
                </div>
                {isSelected && (
                  <Check
                    className={`w-3.5 h-3.5 shrink-0 mt-0.5 ${
                      accent === 'purple' ? 'text-purple-600' : 'text-[#0176D3]'
                    }`}
                  />
                )}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
};
