import React from 'react';
import { useTranslation } from 'react-i18next';
import { STATUS_CONFIG } from '../../types';
import type { LeadStatus } from '../../types';
import { translateLeadStatusLabel } from '../../utils/i18nEnums';

interface StatusBadgeProps {
    status: LeadStatus;
}

export const StatusBadge: React.FC<StatusBadgeProps> = ({ status }) => {
    const { i18n } = useTranslation();
    const config = STATUS_CONFIG[status] || STATUS_CONFIG['Prospecto'];
    const label = translateLeadStatusLabel(config.label, i18n.language);
    return (
        <span className={`inline-flex items-center gap-1.5 px-3 py-1 text-[10px] font-bold uppercase tracking-tight rounded-full ${config.bgColor} ${config.color} border border-current opacity-90`}>
            <span>{config.icon}</span>
            {label}
        </span>
    );
};
