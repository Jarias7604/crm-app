/**
 * ResponseVelocityBadge — F3 of SIA (System for Activity Intelligence)
 *
 * Shows urgent follow-up timing on lead cards and panels.
 * Helps agents and managers spot overdue / hot leads at a glance.
 *
 * Badge states:
 *   🔴 "Vencido Xd" — overdue by X days (days < 0)
 *   🟡 "Hoy"        — follow-up is today (days = 0)
 *   🔵 "Mañana"     — follow-up is tomorrow (days = 1)
 *   (nothing)       — more than 1 day away or no date
 */

import { getLocalDayKey } from '../../utils/followUpStatus';
import { dayKeyToUtcDayIndex } from '../../utils/leadFollowUpColumn';
import { DEFAULT_TIMEZONE } from '../../utils/timezone';

interface ResponseVelocityBadgeProps {
    nextFollowupDate: string | null | undefined;
    /** Company IANA timezone (defaults to America/El_Salvador). Prevents UTC-date off-by-one shifts. */
    companyTimezone?: string;
    /** 'pill' = rounded pill (cards), 'inline' = small inline text (detail panel) */
    variant?: 'pill' | 'inline';
    className?: string;
}

/**
 * Returns calendar days until the follow-up date (negative = overdue) strictly in the company timezone.
 */
function getDaysUntil(dateStr: string, companyTimezone: string): number | null {
    const tz = companyTimezone?.trim() || DEFAULT_TIMEZONE;
    const targetDay = getLocalDayKey(dateStr, tz);
    const todayDay = getLocalDayKey(new Date(), tz);
    if (!targetDay || !todayDay) return null;
    return dayKeyToUtcDayIndex(targetDay) - dayKeyToUtcDayIndex(todayDay);
}

export function ResponseVelocityBadge({
    nextFollowupDate,
    companyTimezone = DEFAULT_TIMEZONE,
    variant = 'pill',
    className = '',
}: ResponseVelocityBadgeProps) {
    if (!nextFollowupDate) return null;

    const days = getDaysUntil(nextFollowupDate, companyTimezone);
    if (days === null) return null;

    // More than 1 day away → not urgent, don't clutter the UI
    if (days > 1) return null;

    let dot = '●';
    let label = '';
    let pillClasses = '';
    let inlineClasses = '';

    if (days < 0) {
        // Overdue
        const absDays = Math.abs(days);
        label = absDays > 1 ? `Vencido ${absDays}d` : 'Vencido';
        pillClasses = 'bg-red-50 border border-red-200 text-red-600';
        inlineClasses = 'text-red-500';
    } else if (days === 0) {
        // Today
        label = 'Hoy';
        pillClasses = 'bg-yellow-50 border border-yellow-200 text-yellow-700';
        inlineClasses = 'text-yellow-600';
    } else {
        // Tomorrow (days === 1)
        label = 'Mañana';
        pillClasses = 'bg-blue-50 border border-blue-200 text-blue-600';
        inlineClasses = 'text-blue-500';
    }

    if (variant === 'inline') {
        return (
            <span className={`inline-flex items-center gap-1 text-[10px] font-black ${inlineClasses} ${className}`}>
                <span className="text-[8px] animate-pulse">{dot}</span>
                {label}
            </span>
        );
    }

    return (
        <span
            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[9px] font-black ${pillClasses} ${className}`}
        >
            <span className="text-[7px] animate-pulse">{dot}</span>
            {label}
        </span>
    );
}
