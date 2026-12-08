import React from 'react';
import '@fontsource/plus-jakarta-sans/500.css';
import '@fontsource/plus-jakarta-sans/600.css';
import '@fontsource/plus-jakarta-sans/700.css';
import '@fontsource/plus-jakarta-sans/800.css';
import {
  AbsoluteFill,
  Img,
  OffthreadVideo,
  Sequence,
  interpolate,
  spring,
  useCurrentFrame,
  useVideoConfig,
} from 'remotion';
import type { ReelBrandKitProps, ReelCompositionProps, WordTiming } from './types';

const FONT = '"Plus Jakarta Sans", "Segoe UI", system-ui, sans-serif';

const norm = (s: string) =>
  String(s || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]/g, '');

const clamp01 = (v: number) => Math.max(0, Math.min(1, v));

function liftAccentForDarkVideo(hex: string): string {
  const m = String(hex || '').trim().match(/^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i);
  if (!m) return '#F43F5E';
  let r = parseInt(m[1], 16);
  let g = parseInt(m[2], 16);
  let b = parseInt(m[3], 16);
  const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  if (lum >= 0.42) return hex;
  // Brighten dark brand colors (e.g. #A71929 crimson) so highlight words POP brightly over dark video footage
  r = Math.min(255, Math.round(r + (255 - r) * 0.48));
  g = Math.min(255, Math.round(g + (255 - g) * 0.22));
  b = Math.min(255, Math.round(b + (255 - b) * 0.25));
  return `#${r.toString(16).padStart(2, '0')}${g.toString(16).padStart(2, '0')}${b.toString(16).padStart(2, '0')}`;
}

const BrandRibbonSvg: React.FC<{ primary: string; secondary: string; drift?: number }> = ({
  primary,
  secondary,
  drift = 0,
}) => (
  <svg
    viewBox="0 0 1080 560"
    style={{
      position: 'absolute',
      top: 0,
      right: 0,
      width: 1080,
      height: 560,
      pointerEvents: 'none',
      transform: `translateY(${drift * 8}px)`,
    }}
  >
    <defs>
      <linearGradient id="brandSwoosh" x1="0%" y1="0%" x2="100%" y2="100%">
        <stop offset="0%" stopColor={primary} />
        <stop offset="100%" stopColor={secondary} />
      </linearGradient>
    </defs>
    <path d="M 560 0 C 740 120, 920 220, 1080 340 L 1080 0 Z" fill="url(#brandSwoosh)" opacity="0.94" />
    <path d="M 690 0 C 830 84, 960 160, 1080 235 L 1080 0 Z" fill="#FFFFFF" opacity="0.14" />
  </svg>
);

const BrandPill: React.FC<{ brand: ReelBrandKitProps; opacity: number; translateY?: number }> = ({
  brand,
  opacity,
  translateY = 0,
}) => {
  const cleanName = brand.name && brand.name.toLowerCase() !== 'general' ? brand.name : 'Arias CRM';
  return (
    <div
      style={{
        position: 'absolute',
        left: 60,
        top: 90,
        opacity,
        transform: `translateY(${translateY}px)`,
        background: 'rgba(255,255,255,0.96)',
        borderRadius: 999,
        padding: '16px 34px',
        display: 'flex',
        alignItems: 'center',
        gap: 14,
        boxShadow: '0 14px 36px rgba(15, 23, 42, 0.28)',
        border: `2px solid ${brand.primary_color}26`,
        maxWidth: 420,
      }}
    >
      {brand.logo_data_url ? (
        <Img
          src={brand.logo_data_url}
          style={{ height: 48, maxWidth: 270, objectFit: 'contain', display: 'block' }}
        />
      ) : (
        <>
          <div
            style={{
              width: 38,
              height: 38,
              borderRadius: 999,
              background: brand.primary_color,
              color: '#FFFFFF',
              fontFamily: FONT,
              fontWeight: 800,
              fontSize: 21,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              flexShrink: 0,
            }}
          >
            {cleanName[0].toUpperCase()}
          </div>
          <span
            style={{
              fontFamily: FONT,
              fontWeight: 800,
              fontSize: 28,
              letterSpacing: -0.5,
              color: brand.secondary_color,
              whiteSpace: 'nowrap',
            }}
          >
            {cleanName.toUpperCase()}
          </span>
        </>
      )}
    </div>
  );
};

const AnimatedTablet3D: React.FC<{
  brand: ReelBrandKitProps;
  localFrame: number;
  fps: number;
  durationFrames: number;
  top?: number;
  contextText?: string;
}> = ({ brand, localFrame, fps, durationFrames, top = 500, contextText = '' }) => {
  const enter = spring({ frame: localFrame, fps, config: { damping: 14, stiffness: 110 } });
  const exit = interpolate(localFrame, [Math.max(10, durationFrames - 12), durationFrames], [1, 0], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });
  const op = Math.min(enter, exit);
  const floatY = Math.sin(localFrame / 18) * 6;
  const cleanName = (brand.name && brand.name.toLowerCase() !== 'general' ? brand.name : 'Arias').slice(0, 14);
  const hay = `${brand.name || ''} ${brand.tagline || ''} ${contextText}`.toLowerCase();
  const isChurch = /iglesia|iclesia|church|ministerio|pastor|comunidad|culto|diezmo|congregac/.test(hay);
  const isHealth = /clinic|medic|doctor|dental|dentist|farmacia|salud|paciente/.test(hay);
  const isErp = /erp|pos|inventario|bodega|dte|hacienda|factura|caja|compras|ventas|contab|crm|negocio/.test(hay);
  const sidebarItems = isChurch
    ? ['Comunidad', 'Miembros', 'Eventos', 'Grupos', 'Ofrendas']
    : isHealth
      ? ['Citas hoy', 'Pacientes', 'Expedientes', 'Recetas', 'Seguimiento']
      : isErp
        ? ['Ventas / POS', 'Inventario', 'Compras', 'Cuentas x Cobrar', 'Reportes']
        : ['Inicio', 'Clientes', 'Servicios', 'Agenda', 'Resultados'];
  const headerTitle = isChurch ? 'Panel Ministerial' : isHealth ? 'Agenda Clínica' : 'Resumen Ejecutivo';
  const kpi1 = isChurch
    ? { label: 'Miembros activos', val: '1,240', delta: '+14%' }
    : isHealth
      ? { label: 'Citas confirmadas', val: '98.5%', delta: '+22%' }
      : isErp
        ? { label: 'Ventas del día', val: '$12,480', delta: '+18%' }
        : { label: 'Crecimiento', val: '+34%', delta: 'Mensual' };
  const kpi2 = isChurch
    ? { label: 'Asistencia', val: '96.2%', delta: 'En alza' }
    : isHealth
      ? { label: 'Satisfacción', val: '4.9 ★', delta: 'Óptimo' }
      : isErp
        ? { label: 'Stock exacto', val: '99.4%', delta: 'Al día' }
        : { label: 'Cumplimiento', val: '99.2%', delta: 'Al día' };
  const bars = [0.42, 0.56, 0.50, 0.72, 0.64, 0.85, 0.96];

  // Dynamic 3-phase Focus Spotlight + Zoom + Animated Pointer Arrow pointing straight at the spoken area!
  const phaseLen = Math.max(24, Math.floor(durationFrames / 3));
  const focusPhase = Math.min(2, Math.floor(localFrame / phaseLen));
  const phaseLocal = localFrame - focusPhase * phaseLen;
  const focusPop = spring({ frame: Math.max(0, phaseLocal), fps, config: { damping: 12, stiffness: 165 } });
  const pulseGlow = 0.75 + Math.sin(localFrame / 4.5) * 0.25;

  // Dynamic camera pan & zoom slightly toward the active focused area on the dashboard
  const zoomTarget = focusPhase === 0 ? { x: 18, y: 14 } : focusPhase === 1 ? { x: -24, y: 14 } : { x: 0, y: -18 };
  const zoomScale = 1.0 + 0.055 * focusPop;

  const focusBadges = isChurch
    ? ['● EN VIVO · +14% Miembros', '✓ 96.2% Asistencia activa', '↗ Crecimiento ministerial']
    : isHealth
      ? ['● EN VIVO · 98.5% Citas', '✓ Atención 4.9 ★ verificada', '↗ Agenda optimizada']
      : isErp
        ? ['● EN VIVO · Ventas +18%', '✓ Stock exacto 99.4% · DTE', '↗ Crecimiento real hoy']
        : ['● EN VIVO · +34% Resultados', '✓ 99.2% Cumplimiento', '↗ Crecimiento continuo'];

  const activeCalloutText = focusBadges[focusPhase] || focusBadges[0];
  const calloutPos =
    focusPhase === 0
      ? { left: 252, top: -72, arrowPath: 'M 218 66 Q 238 118, 224 156', arrowTip: 'M 212 142 L 224 159 L 238 144' }
      : focusPhase === 1
        ? { left: 536, top: -72, arrowPath: 'M 176 66 Q 192 118, 178 156', arrowTip: 'M 164 142 L 178 159 L 192 144' }
        : { left: 446, top: 242, arrowPath: 'M 192 66 Q 222 108, 248 134', arrowTip: 'M 230 135 L 252 137 L 244 116' };

  return (
    <div
      style={{
        position: 'absolute',
        left: 82,
        right: 82,
        top,
        opacity: op,
        transform: `translateY(${(1 - enter) * 80 + floatY}px) translate(${zoomTarget.x * focusPop}px, ${zoomTarget.y * focusPop}px) scale(${(0.92 + 0.08 * enter) * zoomScale}) rotate(-1.2deg)`,
        borderRadius: 34,
        background: '#181C24',
        padding: 16,
        boxShadow: '0 36px 80px rgba(10, 14, 24, 0.56)',
      }}
    >
      {/* Floating Animated Focus Callout Pill + Curved SVG Pointer Arrow pointing at the exact highlighted area */}
      <div
        style={{
          position: 'absolute',
          left: calloutPos.left,
          top: calloutPos.top,
          zIndex: 25,
          opacity: clamp01(focusPop),
          transform: `scale(${0.82 + 0.18 * focusPop}) translateY(${(1 - focusPop) * -18}px)`,
          pointerEvents: 'none',
        }}
      >
        <div
          style={{
            background: brand.primary_color,
            color: '#FFFFFF',
            borderRadius: 999,
            padding: '13px 26px',
            fontSize: 23,
            fontWeight: 800,
            letterSpacing: -0.2,
            border: '3px solid rgba(255,255,255,0.92)',
            boxShadow: `0 14px 36px ${brand.primary_color}CC, 0 8px 20px rgba(0,0,0,0.42)`,
            whiteSpace: 'nowrap',
          }}
        >
          {activeCalloutText}
        </div>
        <svg
          width="280"
          height="168"
          viewBox="0 0 280 168"
          style={{ position: 'absolute', left: 0, top: 0, overflow: 'visible' }}
        >
          <path
            d={calloutPos.arrowPath}
            fill="none"
            stroke="#FFFFFF"
            strokeWidth="9"
            strokeLinecap="round"
            opacity="0.95"
          />
          <path
            d={calloutPos.arrowPath}
            fill="none"
            stroke={brand.primary_color}
            strokeWidth="5"
            strokeLinecap="round"
          />
          <path
            d={calloutPos.arrowTip}
            fill="none"
            stroke="#FFFFFF"
            strokeWidth="9"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <path
            d={calloutPos.arrowTip}
            fill="none"
            stroke={brand.primary_color}
            strokeWidth="5"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      </div>

      <div
        style={{
          borderRadius: 22,
          background: '#F8FAFC',
          overflow: 'hidden',
          display: 'flex',
          height: 540,
          fontFamily: FONT,
        }}
      >
        {/* Dark Sidebar with active highlight tracking current spoken focus */}
        <div
          style={{
            width: 226,
            background: '#1F2430',
            padding: '24px 16px',
            display: 'flex',
            flexDirection: 'column',
            gap: 12,
          }}
        >
          <div style={{ color: '#FFFFFF', fontWeight: 800, fontSize: 20, letterSpacing: 0.4, marginBottom: 8 }}>
            {cleanName.toUpperCase()}
          </div>
          <div
            style={{
              background: focusPhase === 2 ? brand.primary_color : 'rgba(255,255,255,0.08)',
              color: '#FFFFFF',
              borderRadius: 10,
              padding: '10px 14px',
              fontSize: 16,
              fontWeight: 700,
            }}
          >
            Panel en vivo
          </div>
          {sidebarItems.map((lbl, sIdx) => {
            const isHighlighted = (focusPhase === 0 && sIdx === 0) || (focusPhase === 1 && sIdx === 1);
            return (
              <div
                key={lbl}
                style={{
                  background: isHighlighted ? brand.primary_color : 'transparent',
                  color: isHighlighted ? '#FFFFFF' : '#94A3B8',
                  borderRadius: 10,
                  fontSize: 15,
                  fontWeight: isHighlighted ? 800 : 600,
                  padding: '8px 14px',
                }}
              >
                {lbl}
              </div>
            );
          })}
        </div>

        {/* Main Content */}
        <div style={{ flex: 1, padding: '24px 26px', display: 'flex', flexDirection: 'column', gap: 18 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <div style={{ fontSize: 23, fontWeight: 800, color: '#0F172A' }}>{headerTitle}</div>
            <div
              style={{
                background: '#DCFCE7',
                color: '#15803D',
                padding: '6px 14px',
                borderRadius: 999,
                fontSize: 14,
                fontWeight: 800,
              }}
            >
              En tiempo real
            </div>
          </div>

          <div style={{ display: 'flex', gap: 16 }}>
            <div
              style={{
                flex: 1,
                background: focusPhase === 0 ? '#FFF5F6' : '#FFFFFF',
                borderRadius: 16,
                border: focusPhase === 0 ? `3.5px solid ${brand.primary_color}` : '1.5px solid #E2E8F0',
                boxShadow: focusPhase === 0 ? `0 0 ${Math.round(28 * pulseGlow)}px ${brand.primary_color}88` : 'none',
                transform: focusPhase === 0 ? `scale(${1 + 0.045 * focusPop})` : 'scale(1)',
                padding: '16px 18px',
              }}
            >
              <div style={{ fontSize: 14, fontWeight: 700, color: focusPhase === 0 ? brand.primary_color : '#64748B' }}>{kpi1.label}</div>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', marginTop: 8 }}>
                <span style={{ fontSize: 32, fontWeight: 800, color: '#0F172A' }}>{kpi1.val}</span>
                <span style={{ fontSize: 17, fontWeight: 800, color: brand.primary_color }}>{kpi1.delta}</span>
              </div>
            </div>
            <div
              style={{
                flex: 1,
                background: focusPhase === 1 ? '#FFF5F6' : '#FFFFFF',
                borderRadius: 16,
                border: focusPhase === 1 ? `3.5px solid ${brand.primary_color}` : '1.5px solid #E2E8F0',
                boxShadow: focusPhase === 1 ? `0 0 ${Math.round(28 * pulseGlow)}px ${brand.primary_color}88` : 'none',
                transform: focusPhase === 1 ? `scale(${1 + 0.045 * focusPop})` : 'scale(1)',
                padding: '16px 18px',
              }}
            >
              <div style={{ fontSize: 14, fontWeight: 700, color: focusPhase === 1 ? brand.primary_color : '#64748B' }}>{kpi2.label}</div>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', marginTop: 8 }}>
                <span style={{ fontSize: 32, fontWeight: 800, color: '#0F172A' }}>{kpi2.val}</span>
                <span style={{ fontSize: 17, fontWeight: 800, color: '#059669' }}>{kpi2.delta}</span>
              </div>
            </div>
          </div>

          {/* Animated Bar Chart with glowing Focus Ring on Phase 2 */}
          <div
            style={{
              flex: 1,
              background: focusPhase === 2 ? '#FFF5F6' : '#FFFFFF',
              borderRadius: 16,
              border: focusPhase === 2 ? `3.5px solid ${brand.primary_color}` : '1.5px solid #E2E8F0',
              boxShadow: focusPhase === 2 ? `0 0 ${Math.round(28 * pulseGlow)}px ${brand.primary_color}88` : 'none',
              padding: '20px 22px',
              display: 'flex',
              alignItems: 'flex-end',
              gap: 16,
            }}
          >
            {bars.map((ratio, idx) => {
              const grow = spring({
                frame: Math.max(0, localFrame - 6 - idx * 3),
                fps,
                config: { damping: 14, stiffness: 120 },
              });
              return (
                <div
                  key={idx}
                  style={{
                    flex: 1,
                    height: `${Math.round(ratio * grow * 100)}%`,
                    minHeight: 14,
                    borderRadius: 10,
                    background: idx >= bars.length - 2 ? brand.primary_color : `${brand.primary_color}58`,
                  }}
                />
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
};

const AnimatedBenefitPills: React.FC<{
  bullets: string[];
  primary: string;
  localFrame: number;
  fps: number;
  durationFrames: number;
}> = ({ bullets, primary, localFrame, fps, durationFrames }) => {
  const exit = interpolate(localFrame, [Math.max(10, durationFrames - 10), durationFrames], [1, 0], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });
  return (
    <div
      style={{
        position: 'absolute',
        left: 72,
        right: 72,
        top: 560,
        display: 'flex',
        flexDirection: 'column',
        gap: 24,
        opacity: exit,
      }}
    >
      {bullets.slice(0, 3).map((b, idx) => {
        const s = spring({
          frame: Math.max(0, localFrame - idx * 7),
          fps,
          config: { damping: 15, stiffness: 130 },
        });
        return (
          <div
            key={idx}
            style={{
              background: 'rgba(255,255,255,0.95)',
              borderRadius: 28,
              padding: '28px 34px',
              display: 'flex',
              alignItems: 'center',
              gap: 24,
              boxShadow: '0 20px 44px rgba(15, 23, 42, 0.28)',
              borderLeft: `8px solid ${primary}`,
              opacity: s,
              transform: `translateX(${(1 - s) * -70}px)`,
            }}
          >
            <div
              style={{
                width: 52,
                height: 52,
                borderRadius: 999,
                background: `${primary}1A`,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                color: primary,
                fontSize: 30,
                fontWeight: 800,
                flexShrink: 0,
              }}
            >
              ✓
            </div>
            <div
              style={{
                fontFamily: FONT,
                fontSize: 36,
                fontWeight: 800,
                color: '#0F172A',
                lineHeight: 1.2,
              }}
            >
              {b}
            </div>
          </div>
        );
      })}
    </div>
  );
};

const KaraokeCaption: React.FC<{
  words: WordTiming[];
  currentTimeS: number;
  primary: string;
  secondary: string;
}> = ({ words, currentTimeS, primary, secondary }) => {
  if (!words.length) return null;

  // Find active word index and show a clean 4-word window around it
  let activeIdx = words.findIndex((w) => currentTimeS >= w.start - 0.06 && currentTimeS <= w.end + 0.14);
  if (activeIdx < 0) {
    activeIdx = words.findIndex((w) => w.start > currentTimeS) - 1;
    if (activeIdx < 0) activeIdx = words.length - 1;
  }

  const chunkSize = 4;
  const chunkStart = Math.floor(Math.max(0, activeIdx) / chunkSize) * chunkSize;
  const visible = words.slice(chunkStart, chunkStart + chunkSize);

  return (
    <div
      style={{
        position: 'absolute',
        left: 56,
        right: 56,
        bottom: 245,
        display: 'flex',
        justifyContent: 'center',
      }}
    >
      <div
        style={{
          background: 'rgba(255,255,255,0.95)',
          borderRadius: 30,
          padding: '24px 38px',
          boxShadow: '0 22px 54px rgba(10, 14, 24, 0.36)',
          borderBottom: `6px solid ${primary}`,
          display: 'flex',
          flexWrap: 'wrap',
          justifyContent: 'center',
          gap: '10px 16px',
          maxWidth: 940,
        }}
      >
        {visible.map((w, idx) => {
          const isCurrent = chunkStart + idx === activeIdx;
          return (
            <span
              key={`${w.start}-${idx}`}
              style={{
                fontFamily: FONT,
                fontSize: 50,
                fontWeight: 800,
                lineHeight: 1.12,
                letterSpacing: -0.8,
                color: isCurrent ? primary : secondary,
                transform: isCurrent ? 'scale(1.07)' : 'scale(1)',
                display: 'inline-block',
              }}
            >
              {w.text}
            </span>
          );
        })}
      </div>
    </div>
  );
};

const STOP_WORDS = new Set([
  'el', 'la', 'los', 'las', 'de', 'del', 'y', 'a', 'en', 'un', 'una', 'su', 'sus', 'tu', 'tus',
  'mi', 'mis', 'que', 'con', 'se', 'lo', 'no', 'es', 'por', 'para', 'si', 'cada', 'le', 'o', 'sin',
  'como', 'cómo', 'qué', 'que', 'al', 'este', 'esta', 'esto', 'aquí', 'aqui', 'usar', 'usarlo',
]);

const GlassCardsAgencyReel916: React.FC<ReelCompositionProps> = ({
  brand,
  headline,
  cta,
  keywords,
  photoDataUrls,
  videoClipUrls,
  timings,
}) => {
  const frame = useCurrentFrame();
  const { fps, durationInFrames } = useVideoConfig();
  const primary = brand.primary_color || '#A71929';
  const secondary = brand.secondary_color || '#24070B';
  const cleanName = brand.name && brand.name.toLowerCase() !== 'general' ? brand.name : 'Arias CRM';
  const off = timings.offset ?? 0.22;

  const sents = timings.sentences || [];
  const videos = Array.isArray(videoClipUrls) ? videoClipUrls.filter(Boolean) : [];
  const photos = photoDataUrls.length > 0 ? photoDataUrls : [''];

  // Subtle camera punch on keywords
  let punch = 0;
  for (const w of timings.words || []) {
    if (!keywords.some((k) => norm(k) === norm(w.text))) continue;
    const atF = Math.round((w.start + off) * fps) - 2;
    const d = frame - atF;
    if (d >= 0 && d < 18) {
      punch += Math.sin((Math.min(d, 5) / 5) * (Math.PI / 2)) * Math.exp(-Math.max(0, d - 5) / 6);
    }
  }
  punch = Math.min(punch, 0.85);

  const sceneSegments = sents.length > 0
    ? sents.map((s, idx) => {
        const isFinalScene = sents.length > 1 && idx === sents.length - 1;
        const pickedVideo = videos.length === 0
          ? null
          : isFinalScene && videos.length >= 4
            ? videos[videos.length - 1]
            : videos[idx % videos.length];
        return {
          idx,
          text: s.text,
          from: idx === 0 ? 0 : Math.max(0, Math.round((s.start + off) * fps) - 5),
          to: idx + 1 < sents.length ? Math.round((sents[idx + 1].start + off) * fps) + 5 : durationInFrames,
          video: pickedVideo,
          photo: photos[idx % photos.length],
          zoomIn: idx % 2 === 0,
        };
      })
    : [{ idx: 0, text: headline, from: 0, to: durationInFrames, video: videos[0] || null, photo: photos[0], zoomIn: true }];

  const activeSegIdx = Math.max(
    0,
    sceneSegments.findIndex((seg, i) => frame >= seg.from && (i === sceneSegments.length - 1 || frame < sceneSegments[i + 1].from)),
  );
  const activeSeg = sceneSegments[activeSegIdx] || sceneSegments[0];
  const segLocal = Math.max(0, frame - activeSeg.from);
  const segLen = Math.max(15, activeSeg.to - activeSeg.from);
  const isFirst = activeSegIdx === 0;
  const isLast = sceneSegments.length > 1 && activeSegIdx === sceneSegments.length - 1;
  const isMiddleCard = !isFirst && !isLast;

  const cardEnter = spring({ frame: segLocal, fps, config: { damping: 14, stiffness: 130 } });
  const cardExit = isLast
    ? 1
    : interpolate(segLocal, [Math.max(8, segLen - 8), segLen], [1, 0], {
        extrapolateLeft: 'clamp',
        extrapolateRight: 'clamp',
      });
  const cardOp = clamp01(cardEnter * cardExit);
  const ctaPulse = 1 + Math.sin(segLocal / 7) * 0.024;

  // Pick 2-3 high-impact accent words inside each middle glass card (matching reference agency Reel style!)
  const renderTwoToneWords = (sentenceText: string, baseColor: string, accentColor: string, startWordDelay = 0) => {
    const tokens = String(sentenceText || '').trim().split(/\s+/).filter(Boolean);
    if (tokens.length === 0) return null;
    // Highlight last 2 meaningful words (or explicit keyword match)
    const accentIndices = new Set<number>();
    tokens.forEach((tok, i) => {
      if (keywords.some((k) => norm(k) === norm(tok))) accentIndices.add(i);
    });
    if (accentIndices.size === 0 || accentIndices.size > Math.ceil(tokens.length * 0.55)) {
      accentIndices.clear();
      const tailCount = tokens.length <= 4 ? 1 : 2;
      for (let i = Math.max(1, tokens.length - tailCount); i < tokens.length; i++) {
        if (!STOP_WORDS.has(norm(tokens[i])) || i === tokens.length - 1) accentIndices.add(i);
      }
    }
    return tokens.map((tok, i) => {
      const wOp = interpolate(segLocal, [startWordDelay + i * 2, startWordDelay + i * 2 + 6], [0, 1], {
        extrapolateLeft: 'clamp',
        extrapolateRight: 'clamp',
      });
      const isAcc = accentIndices.has(i);
      return (
        <span
          key={i}
          style={{
            color: isAcc ? accentColor : baseColor,
            opacity: wOp,
            display: 'inline-block',
            marginRight: '0.24em',
            transform: `translateY(${(1 - wOp) * 14}px)`,
          }}
        >
          {tok}
        </span>
      );
    });
  };

  const hasNativeWhiteLogo = Boolean(brand.logo_white_data_url);
  const logoSrc = brand.logo_white_data_url || brand.logo_data_url;
  const darkBgAccent = liftAccentForDarkVideo(primary);

  return (
    <AbsoluteFill style={{ backgroundColor: secondary, fontFamily: FONT, overflow: 'hidden' }}>
      {/* 1. Full-Bleed Bright HD Moving-People Video Clips all the way through final CTA! */}
      <AbsoluteFill style={{ transform: `scale(${1 + punch * 0.055})` }}>
        {sceneSegments.map((seg, i) => {
          const len = Math.max(15, seg.to - seg.from);
          return (
            <Sequence key={i} from={seg.from} durationInFrames={len}>
              {seg.video ? (
                <MovingVideoShot src={seg.video} len={len} zoomIn={seg.zoomIn} first={i === 0} />
              ) : (
                <PhotoShot src={seg.photo} len={len} zoomIn={seg.zoomIn} first={i === 0} />
              )}
            </Sequence>
          );
        })}
        {/* Light top & bottom cinema edge vignette ONLY — faces & center stay 100% vivid HD! */}
        <AbsoluteFill
          style={{
            background: `linear-gradient(180deg, rgba(10,12,18,0.54) 0%, rgba(10,12,18,0) 20%, rgba(10,12,18,0) 58%, rgba(10,12,18,0.74) 100%)`,
          }}
        />
      </AbsoluteFill>

      {/* 2. Top-Center Floating Pure-White Official Brand Logo (auto-inverted if only colored logo exists!) */}
      <div
        style={{
          position: 'absolute',
          top: 96,
          left: 0,
          right: 0,
          display: 'flex',
          justifyContent: 'center',
          alignItems: 'center',
          pointerEvents: 'none',
        }}
      >
        {logoSrc ? (
          <Img
            src={logoSrc}
            style={{
              height: 68,
              maxWidth: 380,
              objectFit: 'contain',
              opacity: 0.96,
              ...(hasNativeWhiteLogo ? {} : { filter: 'brightness(0) invert(1)' }),
            }}
          />
        ) : (
          <div
            style={{
              fontSize: 42,
              fontWeight: 800,
              letterSpacing: 3,
              color: 'rgba(255,255,255,0.96)',
              textTransform: 'uppercase',
            }}
          >
            {cleanName}
          </div>
        )}
      </div>

      {/* 3. Scene 0 Hook — Giant Bold Lower-Left 2-Tone Typography directly over full-bleed warm human footage */}
      {isFirst && (
        <div
          style={{
            position: 'absolute',
            left: 68,
            right: 110,
            bottom: 350,
            opacity: cardOp,
            transform: `translateY(${(1 - cardEnter) * 32}px)`,
            fontSize: activeSeg.text.length > 42 ? 74 : 88,
            fontWeight: 800,
            lineHeight: 1.03,
            letterSpacing: -2.2,
            textShadow: '0 8px 30px rgba(0,0,0,0.68)',
          }}
        >
          {renderTwoToneWords(activeSeg.text, '#FFFFFF', darkBgAccent, 0)}
        </div>
      )}

      {/* 4. Middle Scenes — Tall Sleek Translucent Agency Frosted Card over live moving B-roll */}
      {isMiddleCard && (
        <div
          style={{
            position: 'absolute',
            inset: 0,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '0 88px',
            paddingBottom: 60,
          }}
        >
          <div
            style={{
              width: '100%',
              minHeight: 840,
              borderRadius: 56,
              background: 'linear-gradient(160deg, rgba(255, 255, 255, 0.78) 0%, rgba(244, 246, 250, 0.70) 100%)',
              border: '2.5px solid rgba(255, 255, 255, 0.85)',
              boxShadow: '0 28px 72px rgba(10, 14, 24, 0.24), inset 0 2px 0 rgba(255, 255, 255, 0.92)',
              padding: '80px 58px',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              textAlign: 'center',
              opacity: cardOp,
              transform: `scale(${0.92 + 0.08 * cardEnter}) translateY(${(1 - cardEnter) * 24}px)`,
            }}
          >
            <div
              style={{
                fontSize: activeSeg.text.length > 56 ? 60 : activeSeg.text.length > 40 ? 68 : 78,
                fontWeight: 800,
                lineHeight: 1.08,
                letterSpacing: -2.1,
                color: '#1A1D24',
              }}
            >
              {renderTwoToneWords(activeSeg.text, '#1A1D24', primary, 2)}
            </div>
          </div>
        </div>
      )}

      {/* 5. Final CTA Scene — Glowing Glossy Pill Button with Arrow Circle floating directly over live moving footage (FB/IG Safe Zone!) */}
      {isLast && (
        <div
          style={{
            position: 'absolute',
            left: 64,
            right: 64,
            bottom: 330,
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            textAlign: 'center',
            gap: 28,
            opacity: clamp01(cardEnter),
            transform: `translateY(${(1 - cardEnter) * 34}px)`,
          }}
        >
          <div
            style={{
              background: `linear-gradient(180deg, ${primary} 0%, ${secondary} 100%)`,
              border: '3px solid rgba(255,255,255,0.78)',
              borderRadius: 999,
              padding: '28px 42px 28px 58px',
              display: 'inline-flex',
              alignItems: 'center',
              gap: 26,
              boxShadow: `0 0 46px ${primary}BB, 0 18px 44px rgba(0,0,0,0.42)`,
              transform: `scale(${ctaPulse})`,
            }}
          >
            <span
              style={{
                fontSize: cta.length > 22 ? 42 : 48,
                fontWeight: 800,
                color: '#FFFFFF',
                letterSpacing: -0.6,
              }}
            >
              {cta.slice(0, 28)}
            </span>
            <div
              style={{
                width: 68,
                height: 68,
                borderRadius: 999,
                border: '3px solid rgba(255,255,255,0.9)',
                background: 'rgba(255,255,255,0.14)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                color: '#FFFFFF',
                fontSize: 36,
                fontWeight: 800,
              }}
            >
              →
            </div>
          </div>

          <div
            style={{
              fontSize: 54,
              fontWeight: 800,
              lineHeight: 1.12,
              letterSpacing: -1.4,
              color: '#FFFFFF',
              textShadow: '0 6px 26px rgba(0,0,0,0.72)',
              maxWidth: 880,
            }}
          >
            {activeSeg.text.length <= 68 ? activeSeg.text : `${cleanName} · ${headline}`}
          </div>
        </div>
      )}
    </AbsoluteFill>
  );
};

const CinemaKpiReel916: React.FC<ReelCompositionProps> = ({
  brand,
  kicker,
  headline,
  bullets,
  cta,
  keywords,
  photoDataUrls,
  videoClipUrls,
  timings,
}) => {
  const frame = useCurrentFrame();
  const { fps, durationInFrames } = useVideoConfig();
  const primary = brand.primary_color || '#A71929';
  const secondary = brand.secondary_color || '#24070B';
  const darkBgAccent = liftAccentForDarkVideo(primary);
  const cleanName = brand.name && brand.name.toLowerCase() !== 'general' ? brand.name : 'Arias CRM';
  const off = timings.offset ?? 0.22;
  const sents = timings.sentences || [];
  const videos = Array.isArray(videoClipUrls) ? videoClipUrls.filter(Boolean) : [];
  const photos = photoDataUrls.length > 0 ? photoDataUrls : [''];

  let punch = 0;
  for (const w of timings.words || []) {
    if (!keywords.some((k) => norm(k) === norm(w.text))) continue;
    const atF = Math.round((w.start + off) * fps) - 2;
    const d = frame - atF;
    if (d >= 0 && d < 18) {
      punch += Math.sin((Math.min(d, 5) / 5) * (Math.PI / 2)) * Math.exp(-Math.max(0, d - 5) / 6);
    }
  }
  punch = Math.min(punch, 0.9);

  const sceneSegments = sents.length > 0
    ? sents.map((s, idx) => {
        const isFinalScene = sents.length > 1 && idx === sents.length - 1;
        const pickedVideo = videos.length === 0 ? null : isFinalScene && videos.length >= 4 ? videos[videos.length - 1] : videos[idx % videos.length];
        return {
          idx,
          text: s.text,
          from: idx === 0 ? 0 : Math.max(0, Math.round((s.start + off) * fps) - 5),
          to: idx + 1 < sents.length ? Math.round((sents[idx + 1].start + off) * fps) + 5 : durationInFrames,
          video: pickedVideo,
          photo: photos[idx % photos.length],
          zoomIn: idx % 2 === 0,
        };
      })
    : [{ idx: 0, text: headline, from: 0, to: durationInFrames, video: videos[0] || null, photo: photos[0], zoomIn: true }];

  const activeSegIdx = Math.max(
    0,
    sceneSegments.findIndex((seg, i) => frame >= seg.from && (i === sceneSegments.length - 1 || frame < sceneSegments[i + 1].from)),
  );
  const activeSeg = sceneSegments[activeSegIdx] || sceneSegments[0];
  const segLocal = Math.max(0, frame - activeSeg.from);
  const enter = spring({ frame: segLocal, fps, config: { damping: 13, stiffness: 140 } });
  const isLast = sceneSegments.length > 1 && activeSegIdx === sceneSegments.length - 1;
  const isMid = activeSegIdx > 0 && !isLast;
  const hasNativeWhiteLogo = Boolean(brand.logo_white_data_url);
  const logoSrc = brand.logo_white_data_url || brand.logo_data_url;
  const ctaPulse = 1 + Math.sin(segLocal / 7) * 0.025;
  const activeBullet = bullets[(activeSegIdx - 1) % Math.max(1, bullets.length)] || bullets[0] || 'Resultados en tiempo real';

  return (
    <AbsoluteFill style={{ backgroundColor: secondary, fontFamily: FONT, overflow: 'hidden' }}>
      <AbsoluteFill style={{ transform: `scale(${1 + punch * 0.065})` }}>
        {sceneSegments.map((seg, i) => {
          const len = Math.max(15, seg.to - seg.from);
          return (
            <Sequence key={i} from={seg.from} durationInFrames={len}>
              {seg.video ? <MovingVideoShot src={seg.video} len={len} zoomIn={seg.zoomIn} first={i === 0} /> : <PhotoShot src={seg.photo} len={len} zoomIn={seg.zoomIn} first={i === 0} />}
            </Sequence>
          );
        })}
        <AbsoluteFill
          style={{
            background: `linear-gradient(180deg, rgba(10,12,18,0.58) 0%, rgba(10,12,18,0) 22%, rgba(10,12,18,0) 56%, rgba(10,12,18,0.82) 100%)`,
          }}
        />
      </AbsoluteFill>

      <BrandRibbonSvg primary={primary} secondary={secondary} drift={Math.sin(frame / 36)} />

      {/* Top-Left Pure-White Official Logo */}
      <div style={{ position: 'absolute', left: 60, top: 88, pointerEvents: 'none' }}>
        {logoSrc ? (
          <Img
            src={logoSrc}
            style={{
              height: 62,
              maxWidth: 340,
              objectFit: 'contain',
              ...(hasNativeWhiteLogo ? {} : { filter: 'brightness(0) invert(1)' }),
            }}
          />
        ) : (
          <div style={{ fontSize: 38, fontWeight: 800, color: '#FFFFFF', letterSpacing: 2 }}>{cleanName.toUpperCase()}</div>
        )}
      </div>

      {/* Animated Floating Focus Spotlight Badge with Pointing Arrow in Middle Scenes */}
      {isMid && (
        <div
          style={{
            position: 'absolute',
            right: 60,
            top: 310 + (activeSegIdx % 2) * 140,
            opacity: clamp01(enter),
            transform: `translateX(${(1 - enter) * 80}px) scale(${0.9 + 0.1 * enter})`,
            background: 'rgba(255,255,255,0.95)',
            borderRadius: 28,
            padding: '24px 32px',
            borderLeft: `10px solid ${primary}`,
            boxShadow: `0 24px 56px rgba(10,14,24,0.42), 0 0 28px ${primary}66`,
            maxWidth: 660,
          }}
        >
          <div style={{ fontSize: 20, fontWeight: 800, color: primary, textTransform: 'uppercase', letterSpacing: 1 }}>
            ● ENFOQUE CLAVE #{activeSegIdx}
          </div>
          <div style={{ fontSize: 38, fontWeight: 800, color: '#0F172A', lineHeight: 1.15, marginTop: 6 }}>
            {activeBullet}
          </div>
        </div>
      )}

      {/* Lower-Third Bold Kinetic Typography or Glowing CTA */}
      {!isLast ? (
        <div
          style={{
            position: 'absolute',
            left: 64,
            right: 84,
            bottom: 320,
            opacity: clamp01(enter),
            transform: `translateY(${(1 - enter) * 32}px)`,
          }}
        >
          <div
            style={{
              display: 'inline-block',
              background: primary,
              color: '#FFFFFF',
              padding: '8px 22px',
              borderRadius: 999,
              fontSize: 22,
              fontWeight: 800,
              letterSpacing: 1,
              textTransform: 'uppercase',
              marginBottom: 18,
            }}
          >
            {kicker.slice(0, 30)}
          </div>
          <div
            style={{
              fontSize: activeSeg.text.length > 48 ? 62 : 76,
              fontWeight: 800,
              lineHeight: 1.06,
              letterSpacing: -1.8,
              color: '#FFFFFF',
              textShadow: '0 8px 30px rgba(0,0,0,0.72)',
            }}
          >
            {activeSeg.text.split(' ').map((tok, i, arr) => (
              <span key={i} style={{ color: i >= Math.max(1, arr.length - 2) ? darkBgAccent : '#FFFFFF', marginRight: '0.24em', display: 'inline-block' }}>
                {tok}
              </span>
            ))}
          </div>
        </div>
      ) : (
        <div
          style={{
            position: 'absolute',
            left: 64,
            right: 64,
            bottom: 330,
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            textAlign: 'center',
            gap: 26,
            opacity: clamp01(enter),
            transform: `translateY(${(1 - enter) * 34}px)`,
          }}
        >
          <div
            style={{
              background: `linear-gradient(180deg, ${primary} 0%, ${secondary} 100%)`,
              border: '3px solid rgba(255,255,255,0.82)',
              borderRadius: 999,
              padding: '28px 42px 28px 56px',
              display: 'inline-flex',
              alignItems: 'center',
              gap: 24,
              boxShadow: `0 0 46px ${primary}BB, 0 18px 44px rgba(0,0,0,0.44)`,
              transform: `scale(${ctaPulse})`,
            }}
          >
            <span style={{ fontSize: 44, fontWeight: 800, color: '#FFFFFF' }}>{cta.slice(0, 28)}</span>
            <div style={{ width: 64, height: 64, borderRadius: 999, border: '3px solid #FFFFFF', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#FFFFFF', fontSize: 34, fontWeight: 800 }}>
              →
            </div>
          </div>
          <div style={{ fontSize: 52, fontWeight: 800, lineHeight: 1.12, color: '#FFFFFF', textShadow: '0 6px 26px rgba(0,0,0,0.76)', maxWidth: 880 }}>
            {activeSeg.text.length <= 72 ? activeSeg.text : `${cleanName} · ${headline}`}
          </div>
        </div>
      )}
    </AbsoluteFill>
  );
};

export const CreativeReel916: React.FC<ReelCompositionProps> = (props) => {
  if (props.reelStyle === 'glass_cards_reel') {
    return <GlassCardsAgencyReel916 {...props} />;
  }
  if (props.reelStyle === 'cinema_kpi_reel') {
    return <CinemaKpiReel916 {...props} />;
  }
  return <ExecutiveTabletReel916 {...props} />;
};

const ExecutiveTabletReel916: React.FC<ReelCompositionProps> = ({
  brand,
  kicker,
  headline,
  subheadline,
  hookOverlay,
  bullets,
  cta,
  keywords,
  photoDataUrls,
  videoClipUrls,
  timings,
}) => {
  const frame = useCurrentFrame();
  const { fps, durationInFrames } = useVideoConfig();
  const primary = brand.primary_color || '#A71929';
  const secondary = brand.secondary_color || '#24070B';
  const off = timings.offset ?? 0.25;
  const narrTimeS = frame / fps - off;

  const sents = timings.sentences || [];
  const outroStartFrame = Math.min(
    durationInFrames - Math.round(fps * 3.0),
    Math.max(Math.round(fps * 4), Math.round((timings.end_from_s || timings.total_duration - 4) * fps)),
  );

  // Subtle camera punch on keywords
  let punch = 0;
  for (const w of timings.words || []) {
    if (!keywords.some((k) => norm(k) === norm(w.text))) continue;
    const atF = Math.round((w.start + off) * fps) - 2;
    const d = frame - atF;
    if (d >= 0 && d < 20) {
      punch += Math.sin((Math.min(d, 5) / 5) * (Math.PI / 2)) * Math.exp(-Math.max(0, d - 5) / 6);
    }
  }
  punch = Math.min(punch, 1.0);

  // Scene segments for REAL HD moving-people commercial video clips (with photo fallback if offline)
  const videos = Array.isArray(videoClipUrls) ? videoClipUrls.filter(Boolean) : [];
  const photos = photoDataUrls.length > 0 ? photoDataUrls : [''];
  const sceneSegments = sents.length > 0
    ? sents.map((s, idx) => ({
        from: idx === 0 ? 0 : Math.max(0, Math.round((s.start + off) * fps) - 5),
        to: idx + 1 < sents.length ? Math.round((sents[idx + 1].start + off) * fps) + 5 : outroStartFrame + 10,
        video: videos.length > 0 ? videos[idx % videos.length] : null,
        photo: photos[idx % photos.length],
        zoomIn: idx % 2 === 0,
      }))
    : [{ from: 0, to: outroStartFrame + 10, video: videos[0] || null, photo: photos[0], zoomIn: true }];

  const hookEndFrame =
    sents.length > 1
      ? Math.max(Math.round(fps * 2.5), Math.round((sents[1].start + off) * fps))
      : Math.round(fps * 4.0);

  // Give moving-people scenes open breathing room first, then cleanly bring in Act A (Tablet 3D) & Act B (Benefit Pills)
  const middleSpan = Math.max(60, outroStartFrame - hookEndFrame);
  const openFootageEnd = hookEndFrame + Math.round(middleSpan * 0.28);
  const midSplit = openFootageEnd + Math.round((outroStartFrame - openFootageEnd) * 0.54);
  const tabletStart = openFootageEnd;
  const tabletEnd = midSplit;
  const pillsStart = midSplit + 6;
  const pillsEnd = outroStartFrame - 6;

  const hookSpring = spring({ frame, fps, config: { damping: 14, stiffness: 115 } });
  const hookFadeOut = interpolate(frame, [hookEndFrame - 10, hookEndFrame], [1, 0], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });

  const pillOp = Math.min(
    interpolate(frame, [2, 16], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' }),
    interpolate(frame, [outroStartFrame - 8, outroStartFrame], [1, 0], {
      extrapolateLeft: 'clamp',
      extrapolateRight: 'clamp',
    }),
  );

  // Active sentence words for karaoke captions (from sentence 1 until outro)
  const activeSent = sents.find(
    (s, idx) => idx > 0 && idx < sents.length - 1 && narrTimeS >= s.start - 0.1 && narrTimeS <= s.end + 0.25,
  );
  const activeSentWords = activeSent
    ? (timings.words || []).filter((w) => w.s === activeSent.index)
    : [];

  const outroLocal = Math.max(0, frame - outroStartFrame);
  const outroEnter = spring({ frame: outroLocal, fps, config: { damping: 15, stiffness: 100 } });
  const outroFade = interpolate(frame, [outroStartFrame - 10, outroStartFrame + 6], [0, 1], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });
  const ctaPulse = 1 + Math.sin(outroLocal / 8) * 0.022;

  return (
    <AbsoluteFill style={{ backgroundColor: secondary, fontFamily: FONT, overflow: 'hidden' }}>
      {/* 1. Background REAL HD Moving-People Video Clips with Smooth Crossfades & Keyword PunchZoom */}
      <AbsoluteFill style={{ transform: `scale(${1 + punch * 0.065})` }}>
        {sceneSegments.map((seg, i) => {
          const len = Math.max(15, seg.to - seg.from);
          return (
            <Sequence key={i} from={seg.from} durationInFrames={len}>
              {seg.video ? (
                <MovingVideoShot src={seg.video} len={len} zoomIn={seg.zoomIn} first={i === 0} />
              ) : (
                <PhotoShot src={seg.photo} len={len} zoomIn={seg.zoomIn} first={i === 0} />
              )}
            </Sequence>
          );
        })}
        {/* Clear-center broadcast cinema veil: keeps moving people's faces 100% vivid while protecting top/bottom readability */}
        <AbsoluteFill
          style={{
            background: `linear-gradient(180deg, ${secondary}78 0%, rgba(0,0,0,0) 20%, rgba(0,0,0,0) 54%, ${secondary}D4 100%)`,
          }}
        />
      </AbsoluteFill>

      {/* 2. Top-Right Brand Ribbon + Top-Left Official Brand Pill */}
      <div style={{ position: 'absolute', inset: 0, opacity: clamp01(pillOp) }}>
        <BrandRibbonSvg primary={primary} secondary={secondary} drift={Math.sin(frame / 42)} />
        <BrandPill brand={brand} opacity={clamp01(pillOp)} translateY={(1 - clamp01(pillOp)) * -14} />
      </div>

      {/* 3. Scene 0 Kinetic Hook Card */}
      {frame < hookEndFrame + 6 && (
        <div
          style={{
            position: 'absolute',
            left: 58,
            right: 58,
            top: 960,
            opacity: clamp01(hookSpring * hookFadeOut),
            transform: `scale(${0.88 + 0.12 * hookSpring})`,
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            gap: 18,
          }}
        >
          <div
            style={{
              background: primary,
              color: '#FFFFFF',
              padding: '10px 28px',
              borderRadius: 999,
              fontSize: 24,
              fontWeight: 800,
              letterSpacing: 1.2,
              textTransform: 'uppercase',
              boxShadow: '0 10px 24px rgba(0,0,0,0.28)',
            }}
          >
            {kicker.slice(0, 28)}
          </div>
          <div
            style={{
              width: '100%',
              background: 'rgba(255,255,255,0.95)',
              borderRadius: 38,
              padding: '40px 44px',
              borderTop: `8px solid ${primary}`,
              boxShadow: '0 28px 66px rgba(10, 14, 24, 0.42)',
              textAlign: 'center',
            }}
          >
            <div
              style={{
                fontSize: 66,
                fontWeight: 800,
                lineHeight: 1.08,
                letterSpacing: -1.6,
                color: secondary,
                textTransform: 'uppercase',
              }}
            >
              {hookOverlay[0] || headline.slice(0, 26)}
            </div>
            {hookOverlay[1] && (
              <div
                style={{
                  fontSize: 66,
                  fontWeight: 800,
                  lineHeight: 1.08,
                  letterSpacing: -1.6,
                  color: primary,
                  textTransform: 'uppercase',
                  marginTop: 6,
                }}
              >
                {hookOverlay[1]}
              </div>
            )}
          </div>
        </div>
      )}

      {/* 4. Centerpiece Animated 3D Brand Tablet Mockup */}
      {tabletEnd > tabletStart + 15 && frame >= tabletStart && frame <= tabletEnd + 4 && (
        <AnimatedTablet3D
          brand={brand}
          localFrame={frame - tabletStart}
          fps={fps}
          durationFrames={tabletEnd - tabletStart}
          contextText={`${headline} ${subheadline} ${bullets.join(' ')}`}
        />
      )}

      {/* 5. Animated Glassmorphic Benefit Pills */}
      {pillsEnd > pillsStart + 15 && frame >= pillsStart && frame < pillsEnd + 4 && (
        <AnimatedBenefitPills
          bullets={bullets}
          primary={primary}
          localFrame={frame - pillsStart}
          fps={fps}
          durationFrames={pillsEnd - pillsStart}
        />
      )}

      {/* 6. Karaoke Synchronized Subtitles */}
      {frame >= hookEndFrame && frame < outroStartFrame && activeSentWords.length > 0 && (
        <KaraokeCaption
          words={activeSentWords}
          currentTimeS={narrTimeS}
          primary={primary}
          secondary={secondary}
        />
      )}

      {/* 7. Brand Corporate Outro Slate */}
      {frame >= outroStartFrame - 10 && (
        <AbsoluteFill
          style={{
            opacity: outroFade,
            background: `radial-gradient(circle at 80% 15%, ${primary} 0%, ${secondary} 68%)`,
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '0 76px',
            textAlign: 'center',
            gap: 34,
          }}
        >
          <BrandRibbonSvg primary={primary} secondary={secondary} />

          {/* Official Logo Badge */}
          <div
            style={{
              background: 'rgba(255,255,255,0.97)',
              borderRadius: 999,
              padding: '24px 52px',
              boxShadow: '0 24px 60px rgba(0,0,0,0.38)',
              transform: `scale(${0.86 + 0.14 * outroEnter})`,
            }}
          >
            {brand.logo_data_url ? (
              <Img src={brand.logo_data_url} style={{ height: 74, maxWidth: 380, objectFit: 'contain' }} />
            ) : (
              <span style={{ fontSize: 48, fontWeight: 800, color: primary, letterSpacing: -1 }}>
                {(brand.name || 'ARIAS').toUpperCase()}
              </span>
            )}
          </div>

          <div
            style={{
              fontSize: 66,
              fontWeight: 800,
              lineHeight: 1.1,
              color: '#FFFFFF',
              letterSpacing: -1.5,
              transform: `translateY(${(1 - outroEnter) * 28}px)`,
            }}
          >
            {headline}
          </div>

          <div
            style={{
              fontSize: 32,
              fontWeight: 600,
              lineHeight: 1.35,
              color: 'rgba(255,255,255,0.88)',
              maxWidth: 840,
            }}
          >
            {subheadline}
          </div>

          <div
            style={{
              marginTop: 14,
              background: '#FFFFFF',
              color: primary,
              padding: '28px 64px',
              borderRadius: 999,
              fontSize: 36,
              fontWeight: 800,
              letterSpacing: 0.4,
              textTransform: 'uppercase',
              boxShadow: '0 22px 54px rgba(0,0,0,0.34)',
              transform: `scale(${ctaPulse})`,
            }}
          >
            {cta.slice(0, 30)} →
          </div>

          <div style={{ fontSize: 22, fontWeight: 600, color: 'rgba(255,255,255,0.6)', marginTop: 16 }}>
            Imagen ilustrativa · Calidad profesional
          </div>
        </AbsoluteFill>
      )}
    </AbsoluteFill>
  );
};

const MovingVideoShot: React.FC<{ src: string; len: number; zoomIn: boolean; first: boolean }> = ({
  src,
  len,
  zoomIn,
  first,
}) => {
  const f = useCurrentFrame();
  const k = f / Math.max(1, len);
  const scale = zoomIn ? 1.03 + 0.08 * k : 1.11 - 0.07 * k;
  const tx = (zoomIn ? -1 : 1) * 14 * k;
  const fadeIn = first ? 1 : interpolate(f, [0, 9], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
  const fadeOut = interpolate(f, [Math.max(10, len - 9), len], [1, 0], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });
  return (
    <AbsoluteFill style={{ opacity: Math.min(fadeIn, fadeOut) }}>
      <OffthreadVideo
        src={src}
        muted
        style={{
          width: '100%',
          height: '100%',
          objectFit: 'cover',
          transform: `translateX(${tx}px) scale(${scale})`,
        }}
      />
    </AbsoluteFill>
  );
};

const PhotoShot: React.FC<{ src: string; len: number; zoomIn: boolean; first: boolean }> = ({
  src,
  len,
  zoomIn,
  first,
}) => {
  const f = useCurrentFrame();
  const k = f / Math.max(1, len);
  const scale = zoomIn ? 1.04 + 0.11 * k : 1.15 - 0.10 * k;
  const tx = (zoomIn ? -1 : 1) * 18 * k;
  const fadeIn = first ? 1 : interpolate(f, [0, 10], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
  const fadeOut = interpolate(f, [Math.max(10, len - 10), len], [1, 0], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });
  return (
    <AbsoluteFill style={{ opacity: Math.min(fadeIn, fadeOut) }}>
      {src && (
        <Img
          src={src}
          style={{
            width: '100%',
            height: '100%',
            objectFit: 'cover',
            objectPosition: '50% 25%',
            transform: `translateX(${tx}px) scale(${scale})`,
          }}
        />
      )}
    </AbsoluteFill>
  );
};

export const CreativeReelCover916: React.FC<ReelCompositionProps> = ({
  brand,
  kicker,
  headline,
  subheadline,
  hookOverlay,
  cta,
  photoDataUrls,
}) => {
  const primary = brand.primary_color || '#A71929';
  const secondary = brand.secondary_color || '#24070B';
  const darkBgAccent = liftAccentForDarkVideo(primary);
  const heroPhoto = photoDataUrls[0] || '';

  return (
    <AbsoluteFill style={{ backgroundColor: secondary, fontFamily: FONT, overflow: 'hidden' }}>
      {heroPhoto && (
        <Img
          src={heroPhoto}
          style={{ width: '100%', height: '100%', objectFit: 'cover', objectPosition: '50% 20%' }}
        />
      )}
      {/* Clear center portrait veil — ZERO tablet blocking the smiling face on Reel cover thumbnails! */}
      <AbsoluteFill
        style={{
          background: `linear-gradient(180deg, rgba(12,8,14,0.58) 0%, rgba(12,8,14,0.02) 22%, rgba(12,8,14,0.06) 54%, rgba(12,6,12,0.82) 76%, rgba(10,4,10,0.97) 100%)`,
        }}
      />
      <BrandRibbonSvg primary={primary} secondary={secondary} />
      <BrandPill brand={brand} opacity={1} />

      <div
        style={{
          position: 'absolute',
          left: 68,
          right: 68,
          bottom: 112,
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'flex-start',
          gap: 24,
        }}
      >
        <div
          style={{
            display: 'inline-block',
            background: primary,
            color: '#FFFFFF',
            padding: '10px 28px',
            borderRadius: 999,
            fontSize: 22,
            fontWeight: 800,
            letterSpacing: 1,
            textTransform: 'uppercase',
            boxShadow: '0 10px 26px rgba(0,0,0,0.38)',
          }}
        >
          {kicker.slice(0, 30)}
        </div>
        <div
          style={{
            fontSize: 80,
            fontWeight: 800,
            lineHeight: 1.05,
            letterSpacing: -2,
            color: '#FFFFFF',
            textTransform: 'uppercase',
            textShadow: '0 8px 30px rgba(0,0,0,0.65)',
          }}
        >
          <div>{hookOverlay[0] || headline}</div>
          {hookOverlay[1] && <div style={{ color: darkBgAccent }}>{hookOverlay[1]}</div>}
        </div>
        <div style={{ fontSize: 32, fontWeight: 600, color: 'rgba(241,245,249,0.94)', lineHeight: 1.32, maxWidth: 920 }}>
          {subheadline}
        </div>
        <div
          style={{
            marginTop: 8,
            background: `linear-gradient(180deg, ${primary} 0%, ${secondary} 100%)`,
            border: '3px solid rgba(255,255,255,0.82)',
            color: '#FFFFFF',
            padding: '26px 64px',
            borderRadius: 999,
            fontSize: 34,
            fontWeight: 800,
            textTransform: 'uppercase',
            boxShadow: `0 0 42px ${primary}AA, 0 18px 44px rgba(0,0,0,0.45)`,
          }}
        >
          {cta.slice(0, 28)} →
        </div>
        <div style={{ fontSize: 20, fontWeight: 600, color: 'rgba(203,213,225,0.72)' }}>
          Portada 9:16 HD · Imagen ilustrativa
        </div>
      </div>
    </AbsoluteFill>
  );
};
