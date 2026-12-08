import React from 'react';
import type { CreativeFormat, CreativeSuiteMode } from '../../services/creativeAgentService';

/**
 * Clean Swiss-minimalist SVG vector illustrations crafted specifically for
 * CRM Creative Agent (Arias CRM official blue/navy palette: #0176D3, #032D60, #EEF5FC).
 */

export function CreativeFlowIllustration({ mode }: { mode: CreativeSuiteMode }) {
  const hasPlanning = mode === 'full_suite' || mode === 'creative_and_planning';
  const hasMeta = mode === 'full_suite' || mode === 'creative_and_meta';

  return (
    <svg viewBox="0 0 420 120" className="w-full max-w-[420px] h-auto" aria-hidden="true">
      <defs>
        <linearGradient id="caBlueGrad" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#0176D3" />
          <stop offset="100%" stopColor="#032D60" />
        </linearGradient>
        <linearGradient id="caSoftCard" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#FFFFFF" />
          <stop offset="100%" stopColor="#F8FAFC" />
        </linearGradient>
      </defs>

      {/* Connector lines */}
      <path d="M108 60 H156" stroke="#93C5FD" strokeWidth="2.2" strokeDasharray="4 4" fill="none" />
      <path d="M264 60 C286 60 286 28 308 28" stroke={hasMeta ? '#0176D3' : '#CBD5E1'} strokeWidth="2" fill="none" />
      <path d="M264 60 H308" stroke={hasPlanning ? '#0176D3' : '#CBD5E1'} strokeWidth="2" fill="none" />
      <path d="M264 60 C286 60 286 92 308 92" stroke="#10B981" strokeWidth="2" fill="none" />

      {/* Left Node: Brand Kit & Brief */}
      <rect x="8" y="26" width="100" height="68" rx="14" fill="url(#caSoftCard)" stroke="#CBD5E1" strokeWidth="1.3" />
      <circle cx="30" cy="48" r="10" fill="#EEF5FC" />
      <rect x="25" y="43" width="10" height="10" rx="3" fill="#0176D3" />
      <rect x="46" y="42" width="48" height="6" rx="3" fill="#032D60" />
      <rect x="46" y="53" width="36" height="4.5" rx="2.25" fill="#94A3B8" />
      <rect x="20" y="70" width="76" height="12" rx="6" fill="#EEF5FC" />
      <text x="58" y="79" textAnchor="middle" fontSize="8" fontWeight="700" fill="#0176D3" fontFamily="system-ui">
        Brand Kit + IA
      </text>

      {/* Center Node: Creative Agent Core */}
      <rect x="156" y="18" width="108" height="84" rx="16" fill="url(#caBlueGrad)" />
      <circle cx="210" cy="44" r="13" fill="rgba(255,255,255,0.16)" />
      <path
        d="M210 35 L212.5 41.5 L219 44 L212.5 46.5 L210 53 L207.5 46.5 L201 44 L207.5 41.5 Z"
        fill="#FFFFFF"
      />
      <text x="210" y="72" textAnchor="middle" fontSize="10" fontWeight="800" fill="#FFFFFF" fontFamily="system-ui">
        CREATIVE AGENT
      </text>
      <text x="210" y="86" textAnchor="middle" fontSize="8" fontWeight="600" fill="#BFDBFE" fontFamily="system-ui">
        QA Visual · Cero PII
      </text>

      {/* Right Top: Meta Ads ($0 extra) */}
      <rect
        x="308"
        y="12"
        width="104"
        height="30"
        rx="9"
        fill={hasMeta ? '#EEF5FC' : '#F8FAFC'}
        stroke={hasMeta ? '#93C5FD' : '#E2E8F0'}
        strokeWidth="1.2"
      />
      <circle cx="322" cy="27" r="5" fill={hasMeta ? '#0176D3' : '#CBD5E1'} />
      <text x="333" y="30" fontSize="8.5" fontWeight="700" fill={hasMeta ? '#032D60' : '#94A3B8'} fontFamily="system-ui">
        Meta ($0 extra)
      </text>

      {/* Right Middle: Social Planning */}
      <rect
        x="308"
        y="45"
        width="104"
        height="30"
        rx="9"
        fill={hasPlanning ? '#EEF5FC' : '#F8FAFC'}
        stroke={hasPlanning ? '#93C5FD' : '#E2E8F0'}
        strokeWidth="1.2"
      />
      <circle cx="322" cy="60" r="5" fill={hasPlanning ? '#0176D3' : '#CBD5E1'} />
      <text x="333" y="63" fontSize="8.5" fontWeight="700" fill={hasPlanning ? '#032D60' : '#94A3B8'} fontFamily="system-ui">
        Planning FB+IG
      </text>

      {/* Right Bottom: Descarga HD (Always Active) */}
      <rect x="308" y="78" width="104" height="30" rx="9" fill="#ECFDF5" stroke="#A7F3D0" strokeWidth="1.2" />
      <circle cx="322" cy="93" r="5" fill="#10B981" />
      <text x="333" y="96" fontSize="8.5" fontWeight="700" fill="#065F46" fontFamily="system-ui">
        Descarga HD
      </text>
    </svg>
  );
}

export function FormatVectorBadge({ format, active }: { format: CreativeFormat; active?: boolean }) {
  const stroke = active ? '#0176D3' : '#64748B';
  const fillSoft = active ? '#EEF5FC' : '#F8FAFC';

  if (format === 'flyer_4_5') {
    return (
      <svg viewBox="0 0 48 48" className="w-10 h-10 shrink-0" aria-hidden="true">
        <rect x="10" y="5" width="28" height="38" rx="6" fill={fillSoft} stroke={stroke} strokeWidth="2" />
        <rect x="14" y="10" width="14" height="4" rx="2" fill={stroke} />
        <rect x="14" y="17" width="20" height="3" rx="1.5" fill={active ? '#60A5FA' : '#CBD5E1'} />
        <rect x="14" y="23" width="20" height="15" rx="4" fill={active ? '#DBEAFE' : '#E2E8F0'} />
        <circle cx="20" cy="29" r="2.5" fill={stroke} />
        <path d="M16 36 L22 31 L27 34 L31 29 L33 36 Z" fill={stroke} opacity="0.6" />
      </svg>
    );
  }

  if (format === 'carousel_4_5') {
    return (
      <svg viewBox="0 0 48 48" className="w-10 h-10 shrink-0" aria-hidden="true">
        <rect x="22" y="9" width="20" height="30" rx="5" fill="#F1F5F9" stroke="#CBD5E1" strokeWidth="1.6" />
        <rect x="14" y="7" width="22" height="34" rx="5" fill={fillSoft} stroke={stroke} strokeWidth="2" />
        <rect x="6" y="11" width="10" height="26" rx="4" fill="#F8FAFC" stroke="#CBD5E1" strokeWidth="1.5" />
        <rect x="18" y="13" width="12" height="3.5" rx="1.75" fill={stroke} />
        <rect x="18" y="20" width="14" height="12" rx="3" fill={active ? '#DBEAFE' : '#E2E8F0'} />
        <circle cx="21" cy="36" r="1.5" fill={stroke} />
        <circle cx="25" cy="36" r="1.5" fill="#94A3B8" />
        <circle cx="29" cy="36" r="1.5" fill="#94A3B8" />
      </svg>
    );
  }

  if (format === 'reel_9_16') {
    return (
      <svg viewBox="0 0 48 48" className="w-10 h-10 shrink-0" aria-hidden="true">
        <rect x="13" y="4" width="22" height="40" rx="6" fill={fillSoft} stroke={stroke} strokeWidth="2" />
        <circle cx="24" cy="21" r="7" fill={active ? '#0176D3' : '#94A3B8'} />
        <path d="M22 17.8 L27.5 21 L22 24.2 Z" fill="#FFFFFF" />
        <rect x="17" y="33" width="14" height="3" rx="1.5" fill={stroke} opacity="0.7" />
        <rect x="19" y="38" width="10" height="2.2" rx="1.1" fill="#94A3B8" />
      </svg>
    );
  }

  return (
    <svg viewBox="0 0 48 48" className="w-10 h-10 shrink-0" aria-hidden="true">
      <rect x="8" y="8" width="32" height="32" rx="8" fill={fillSoft} stroke={stroke} strokeWidth="2" />
      <rect x="14" y="15" width="20" height="3.5" rx="1.75" fill={stroke} />
      <rect x="14" y="22" width="16" height="3" rx="1.5" fill="#94A3B8" />
      <rect x="14" y="28" width="12" height="3" rx="1.5" fill="#94A3B8" />
      <circle cx="33" cy="30" r="3" fill={active ? '#0176D3' : '#CBD5E1'} />
    </svg>
  );
}

export function AutopilotShieldIllustration() {
  return (
    <svg viewBox="0 0 120 96" className="w-24 h-20 shrink-0" aria-hidden="true">
      <defs>
        <linearGradient id="shieldBg" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#EEF5FC" />
          <stop offset="100%" stopColor="#DBEAFE" />
        </linearGradient>
      </defs>
      <rect x="6" y="10" width="108" height="76" rx="18" fill="url(#shieldBg)" />
      <path
        d="M60 22 L84 31 V49 C84 63 73 73 60 78 C47 73 36 63 36 49 V31 Z"
        fill="#FFFFFF"
        stroke="#0176D3"
        strokeWidth="2.5"
      />
      <path
        d="M51 50 L57 56 L70 43"
        fill="none"
        stroke="#10B981"
        strokeWidth="3.2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <rect x="74" y="58" width="34" height="18" rx="9" fill="#032D60" />
      <text x="91" y="70" textAnchor="middle" fontSize="8.5" fontWeight="800" fill="#FFFFFF" fontFamily="system-ui">
        $0 extra
      </text>
    </svg>
  );
}
