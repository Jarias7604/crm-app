import React from 'react';
import { useTranslation } from 'react-i18next';
import { PRIORITY_CONFIG } from '../../types';
import type { LeadPriority } from '../../types';
import { translateLeadPriorityLabel } from '../../utils/i18nEnums';

interface PriorityBadgeProps {
    priority: LeadPriority;
}

export const PriorityBadge: React.FC<PriorityBadgeProps> = ({ priority }) => {
    const { i18n } = useTranslation();
    const config = (PRIORITY_CONFIG as any)[priority] || (PRIORITY_CONFIG as any)['medium'];

    const icons: Record<string, string> = {
        very_high: '🔥',
        high: '⚡',
        medium: '🕑',
        low: '💤'
    };

    return (
        <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-[10px] font-black uppercase tracking-wider rounded-md ${config.color} ${config.textColor} shadow-sm`}>
            <span>{icons[priority]}</span>
            {translateLeadPriorityLabel(priority, i18n.language) || config.label}
        </span>
    );
};
