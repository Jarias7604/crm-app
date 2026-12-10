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
import type {
  CreativeFinish,
  LogoPosition,
  LotMapItemProps,
  ReelBrandKitProps,
  ReelCompositionProps,
  ReelSceneDirectiveProps,
  ReelWorkflowDemoProps,
  SceneFocusHighlight,
  SceneVisualEntrance,
  TimedMotionCue,
  WordTiming,
} from './types';

const FONT = '"Plus Jakarta Sans", "Segoe UI", system-ui, sans-serif';

const norm = (s: string) =>
  String(s || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]/g, '');

const clamp01 = (v: number) => Math.max(0, Math.min(1, v));

function truncateWords(text: string, maxLen: number): string {
  const clean = String(text || '').replace(/\s+/g, ' ').trim();
  if (clean.length <= maxLen) return clean;
  const slice = clean.slice(0, maxLen);
  const lastSpace = slice.lastIndexOf(' ');
  let cut = (lastSpace >= Math.floor(maxLen * 0.5) ? slice.slice(0, lastSpace) : slice).trim();
  // Never end on a dangling Spanish preposition/connector or unclosed parenthesis!
  cut = cut.replace(/\([^)]*$/, '').replace(/[,:;.\-–—(]+$/, '').trim();
  cut = cut
    .replace(/\s+\b(?:y|e|o|u|de|del|al|en|con|para|por|el|la|los|las|su|sus|un|una)\s*$/i, '')
    .trim();
  return cut;
}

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

function hexSaturation(hex: string): number {
  const m = String(hex || '').trim().match(/^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i);
  if (!m) return 0;
  const r = parseInt(m[1], 16) / 255;
  const g = parseInt(m[2], 16) / 255;
  const b = parseInt(m[3], 16) / 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  if (max === min) return 0;
  const l = (max + min) / 2;
  return l > 0.5 ? (max - min) / (2 - max - min) : (max - min) / (max + min);
}

function hexLuminance(hex: string): number {
  const m = String(hex || '').trim().match(/^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i);
  if (!m) return 0.5;
  return (0.299 * parseInt(m[1], 16) + 0.587 * parseInt(m[2], 16) + 0.114 * parseInt(m[3], 16)) / 255;
}

function buildBrandGradient(primary: string, secondary: string, accent?: string, brandName?: string): {
  grad: string;
  orbLeft: string;
  orbRight: string;
} {
  const nameL = String(brandName || '').toLowerCase();
  const acc = String(accent || '').trim();
  const accL = acc.toLowerCase();
  // Exact Claude Iclesia™ 3-stop luminous gradient (cyan -> azul -> violeta)
  if (nameL.includes('iclesia') || accL === '#06c7d9' || primary.toLowerCase() === '#06c7d9') {
    return {
      grad: 'linear-gradient(90deg, #06C7D9 0%, #2563EB 52%, #6D4AFF 100%)',
      orbLeft: '#06C7D9',
      orbRight: '#6D4AFF',
    };
  }
  // Exact Claude AI + LEAN™ luminous gradient (celeste -> azul eléctrico -> índigo)
  if (nameL.includes('lean') || accL === '#38bdf8') {
    return {
      grad: 'linear-gradient(90deg, #0EA5E9 0%, #2563EB 55%, #1D4ED8 100%)',
      orbLeft: '#38BDF8',
      orbRight: '#2563EB',
    };
  }
  // Only treat accent as a gradient stop if it is a vibrant mid-tone color (NEVER near-white pastel tints like #EEF5FC or #FDF2F3!)
  const accLum = hexLuminance(acc);
  if (/^#[0-9a-f]{6}$/i.test(acc) && hexSaturation(acc) >= 0.45 && accLum >= 0.22 && accLum <= 0.68 && accL !== primary.toLowerCase()) {
    return {
      grad: `linear-gradient(90deg, ${acc} 0%, ${primary} 54%, ${secondary} 100%)`,
      orbLeft: acc,
      orbRight: primary,
    };
  }
  // Rich high-contrast gradient on white backgrounds: primary -> deep vivid secondary (razor-sharp legibility!)
  const pLum = hexLuminance(primary);
  const brightMid = pLum < 0.34 ? liftAccentForDarkVideo(primary) : primary;
  return {
    grad: `linear-gradient(90deg, ${primary} 0%, ${brightMid} 48%, ${secondary} 100%)`,
    orbLeft: liftAccentForDarkVideo(primary),
    orbRight: primary,
  };
}

const GradText: React.FC<{ gradient: string; children: React.ReactNode; style?: React.CSSProperties }> = ({
  gradient,
  children,
  style,
}) => (
  <span
    style={{
      backgroundImage: gradient,
      WebkitBackgroundClip: 'text',
      backgroundClip: 'text',
      color: 'transparent',
      WebkitTextFillColor: 'transparent',
      ...style,
    }}
  >
    {children}
  </span>
);

const CTA_ENTER_LOCAL_FRAME = 24; // Exact sync with build_audio.py CTA_BUTTON_ENTER_OFFSET_S (24 / 30 = 0.80s)

const LOT_STATUS_PALETTE: Record<
  'disponible' | 'reservado' | 'vendido',
  { bg: string; border: string; text: string; dot: string; label: string }
> = {
  disponible: { bg: '#DCFCE7', border: '#16A34A', text: '#15803D', dot: '#16A34A', label: 'Disponible' },
  reservado: { bg: '#FEF3C7', border: '#D97706', text: '#B45309', dot: '#D97706', label: 'Reservado' },
  vendido: { bg: '#FEE2E2', border: '#DC2626', text: '#B91C1C', dot: '#DC2626', label: 'Vendido' },
};

function resolveCueTriggerFrame(
  cue: TimedMotionCue,
  timings: ReelCompositionProps['timings'],
  fps: number,
  outroStartFrame: number,
): { startFrame: number; endFrame: number } {
  const off = timings.offset ?? 0.25;
  const sents = timings.sentences || [];
  const words = timings.words || [];
  const scIdx0 = Math.max(0, (cue.scene_index || 1) - 1);
  const sent = sents[scIdx0];
  const nextSent = sents[scIdx0 + 1];
  const sceneStartF = sent ? Math.max(0, Math.round((sent.start + off) * fps)) : 0;
  const sceneEndF = nextSent
    ? Math.min(outroStartFrame, Math.round((nextSent.start + off) * fps) + 8)
    : outroStartFrame;

  const twNorm = norm(cue.trigger_word || '');
  const sceneWords = words.filter((w) => w.s === scIdx0);
  if (twNorm && sceneWords.length > 0) {
    const exact = sceneWords.find((w) => norm(w.text) === twNorm);
    if (exact) {
      return { startFrame: Math.max(0, Math.round((exact.start + off) * fps)), endFrame: sceneEndF };
    }
    const stem = twNorm.length >= 5 ? twNorm.slice(0, 6) : twNorm;
    if (stem.length >= 4) {
      const partial = sceneWords.find((w) => {
        const wn = norm(w.text);
        return wn.startsWith(stem) || (wn.length >= 5 && stem.startsWith(wn.slice(0, 5)));
      });
      if (partial) {
        return { startFrame: Math.max(0, Math.round((partial.start + off) * fps)), endFrame: sceneEndF };
      }
    }
  }
  const orderDelay = Math.max(0, (cue.order || 1) - 1) * Math.round(fps * 0.75);
  return { startFrame: Math.min(sceneEndF - 12, sceneStartF + orderDelay), endFrame: sceneEndF };
}

function computeEntranceTransform(
  entrance: SceneVisualEntrance | undefined,
  localF: number,
  fps: number,
): { opacity: number; transform: string; glow: number } {
  const kind = entrance || 'slide';
  if (kind === 'fade') {
    const t = interpolate(localF, [0, 11], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
    const ease = 1 - Math.pow(1 - t, 3);
    return { opacity: ease, transform: `translateY(${(1 - ease) * 14}px)`, glow: 0 };
  }
  if (kind === 'highlight') {
    const sp = spring({ frame: Math.max(0, localF), fps, config: { damping: 11, mass: 0.68, stiffness: 185 } });
    const glow = interpolate(localF, [0, 8, 24], [0, 1, 0.15], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
    return {
      opacity: clamp01(sp * 1.4),
      transform: `scale(${0.82 + 0.18 * sp}) translateY(${(1 - sp) * 20}px)`,
      glow,
    };
  }
  const sp = spring({ frame: Math.max(0, localF), fps, config: { damping: 14, mass: 0.75, stiffness: 150 } });
  return {
    opacity: clamp01(sp * 1.35),
    transform: `translateX(${(1 - sp) * 68}px) scale(${0.95 + 0.05 * sp})`,
    glow: 0,
  };
}

/**
 * Universal Word-Synchronized Motion Cue Layer:
 * Renders animated Calendar (entering on "cierre" synced with soft click SFX),
 * ordered Role/Department Cards (e.g. "Ventas" then "Administración" in exact spoken order),
 * Lot-Map semantic badge, or crisp status pills — always face-safe & brand-tinted!
 */
const TimedSceneCueLayer: React.FC<{
  brand: ReelBrandKitProps;
  cues: TimedMotionCue[];
  sceneDirectives?: ReelSceneDirectiveProps[];
  timings: ReelCompositionProps['timings'];
  frame: number;
  fps: number;
  outroStartFrame: number;
  creativeFinish?: CreativeFinish;
}> = ({ brand, cues, sceneDirectives, timings, frame, fps, outroStartFrame, creativeFinish = 'dinamico_comercial' }) => {
  if (frame >= outroStartFrame - 2) return null;
  const primary = brand.primary_color || '#0176D3';
  const secondary = brand.secondary_color || '#071640';
  const { grad } = buildBrandGradient(primary, secondary, brand.accent_color, brand.name);
  const isSobrio = creativeFinish === 'sobrio';

  const mergedCues: TimedMotionCue[] = [];
  const seenIds = new Set<string>();
  for (const d of sceneDirectives || []) {
    for (const c of d.motion_cues || []) {
      const k = c.id || `${c.scene_index}_${c.trigger_word}_${c.kind}`;
      if (!seenIds.has(k)) {
        seenIds.add(k);
        mergedCues.push({ ...c, entrance: c.entrance || d.visual_entrance });
      }
    }
  }
  for (const c of cues || []) {
    const k = c.id || `${c.scene_index}_${c.trigger_word}_${c.kind}`;
    if (!seenIds.has(k)) {
      seenIds.add(k);
      mergedCues.push(c);
    }
  }
  if (mergedCues.length === 0) return null;

  const activeItems = mergedCues
    .map((cue) => {
      const { startFrame, endFrame } = resolveCueTriggerFrame(cue, timings, fps, outroStartFrame);
      if (frame < startFrame || frame > endFrame + 6) return null;
      return { cue, startFrame, endFrame, localF: frame - startFrame };
    })
    .filter((x): x is { cue: TimedMotionCue; startFrame: number; endFrame: number; localF: number } => Boolean(x));

  if (activeItems.length === 0) return null;

  const calendarItems = activeItems.filter((a) => a.cue.kind === 'calendar');
  const roleItems = activeItems
    .filter((a) => a.cue.kind === 'role_card')
    .sort((a, b) => (a.cue.order || 0) - (b.cue.order || 0) || a.startFrame - b.startFrame);
  const otherItems = activeItems.filter((a) => a.cue.kind !== 'calendar' && a.cue.kind !== 'role_card');

  return (
    <div style={{ position: 'absolute', inset: 0, zIndex: 35, pointerEvents: 'none', fontFamily: FONT }}>
      {/* 1. Word-synced Calendar Card (top-right safe corner below brand ribbon — enters right when voice mentions "cierre"!) */}
      {calendarItems.map(({ cue, localF, startFrame, endFrame }) => {
        const anim = computeEntranceTransform(cue.entrance, localF, fps);
        const out = interpolate(frame, [Math.max(startFrame + 12, endFrame - 7), endFrame + 4], [1, 0], {
          extrapolateLeft: 'clamp',
          extrapolateRight: 'clamp',
        });
        const checkPop = spring({ frame: Math.max(0, localF - 6), fps, config: { damping: 12, stiffness: 170 } });
        return (
          <div
            key={cue.id}
            style={{
              position: 'absolute',
              top: 248,
              right: 48,
              width: 392,
              opacity: clamp01(anim.opacity * out),
              transform: anim.transform,
              borderRadius: 28,
              background: isSobrio ? 'rgba(250,249,246,0.97)' : 'rgba(255,255,255,0.97)',
              border: `2.5px solid ${anim.glow > 0.2 ? primary : `${primary}38`}`,
              boxShadow:
                anim.glow > 0.2
                  ? `0 22px 54px rgba(7,22,64,0.28), 0 0 28px ${primary}66`
                  : '0 22px 50px rgba(7,22,64,0.24)',
              overflow: 'hidden',
            }}
          >
            <div
              style={{
                background: isSobrio ? '#111827' : grad,
                padding: '14px 22px',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                color: '#FFFFFF',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="#FFFFFF" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
                  <rect x="3" y="4" width="18" height="18" rx="3" />
                  <line x1="16" y1="2" x2="16" y2="6" />
                  <line x1="8" y1="2" x2="8" y2="6" />
                  <line x1="3" y1="10" x2="21" y2="10" />
                </svg>
                <span style={{ fontSize: 18, fontWeight: 800, letterSpacing: 1.1, textTransform: 'uppercase' }}>
                  {truncateWords(cue.badge || 'CIERRE', 18)}
                </span>
              </div>
              <span
                style={{
                  background: 'rgba(255,255,255,0.22)',
                  borderRadius: 999,
                  padding: '4px 12px',
                  fontSize: 14,
                  fontWeight: 800,
                }}
              >
                AL DÍA
              </span>
            </div>
            <div style={{ padding: '16px 20px 18px', display: 'flex', flexDirection: 'column', gap: 12 }}>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(5, 1fr)', gap: 8 }}>
                {['26', '27', '28', '29', '30'].map((day, dIdx) => {
                  const isTarget = dIdx === 4;
                  return (
                    <div
                      key={day}
                      style={{
                        height: 44,
                        borderRadius: 12,
                        background: isTarget ? (isSobrio ? primary : grad) : '#F1F5F9',
                        color: isTarget ? '#FFFFFF' : '#475569',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        fontSize: 19,
                        fontWeight: 800,
                        transform: isTarget ? `scale(${0.86 + 0.14 * checkPop})` : 'scale(1)',
                        boxShadow: isTarget ? `0 8px 18px ${primary}55` : 'none',
                      }}
                    >
                      {isTarget ? '✓ 30' : day}
                    </div>
                  );
                })}
              </div>
              <div>
                <div style={{ fontSize: 23, fontWeight: 800, color: '#0F172A', lineHeight: 1.15 }}>
                  {truncateWords(cue.title, 28)}
                </div>
                {cue.subtitle && (
                  <div style={{ fontSize: 16, fontWeight: 600, color: '#475569', marginTop: 3 }}>
                    {truncateWords(cue.subtitle, 40)}
                  </div>
                )}
              </div>
            </div>
          </div>
        );
      })}

      {/* 2. Word-synced Sequential Area/Role Cards (e.g., Ventas FIRST, then Administración SECOND!) */}
      {roleItems.length > 0 && (
        <div
          style={{
            position: 'absolute',
            top: calendarItems.length > 0 ? 498 : 248,
            right: 48,
            width: 410,
            display: 'flex',
            flexDirection: 'column',
            gap: 14,
          }}
        >
          {roleItems.map(({ cue, localF, startFrame, endFrame }, rIdx) => {
            const anim = computeEntranceTransform(cue.entrance, localF, fps);
            const out = interpolate(frame, [Math.max(startFrame + 12, endFrame - 7), endFrame + 4], [1, 0], {
              extrapolateLeft: 'clamp',
              extrapolateRight: 'clamp',
            });
            return (
              <div
                key={cue.id}
                style={{
                  opacity: clamp01(anim.opacity * out),
                  transform: anim.transform,
                  borderRadius: 24,
                  background: isSobrio ? 'rgba(250,249,246,0.97)' : 'rgba(255,255,255,0.97)',
                  border: `2px solid ${primary}38`,
                  borderLeft: `9px solid ${rIdx === 0 ? primary : secondary}`,
                  padding: '16px 22px',
                  boxShadow:
                    anim.glow > 0.2
                      ? `0 18px 42px rgba(7,22,64,0.24), 0 0 24px ${primary}55`
                      : '0 18px 40px rgba(7,22,64,0.22)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 14,
                }}
              >
                <div style={{ minWidth: 0 }}>
                  <div
                    style={{
                      fontSize: 14,
                      fontWeight: 800,
                      color: primary,
                      letterSpacing: 0.9,
                      textTransform: 'uppercase',
                    }}
                  >
                    {truncateWords(cue.badge || `0${rIdx + 1}`, 22)}
                  </div>
                  <div style={{ fontSize: 27, fontWeight: 800, color: '#0F172A', lineHeight: 1.12, marginTop: 2 }}>
                    {truncateWords(cue.title, 24)}
                  </div>
                  {cue.subtitle && (
                    <div style={{ fontSize: 16, fontWeight: 600, color: '#475569', marginTop: 3 }}>
                      {truncateWords(cue.subtitle, 38)}
                    </div>
                  )}
                </div>
                <div
                  style={{
                    width: 44,
                    height: 44,
                    borderRadius: 14,
                    background: rIdx === 0 ? grad : secondary,
                    color: '#FFFFFF',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    fontSize: 22,
                    fontWeight: 800,
                    flexShrink: 0,
                  }}
                >
                  ✓
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* 3. Lot-Map Semantic Pill or Floating Notification Status Pill */}
      {otherItems.map(({ cue, localF, startFrame, endFrame }) => {
        const anim = computeEntranceTransform(cue.entrance, localF, fps);
        const out = interpolate(frame, [Math.max(startFrame + 12, endFrame - 7), endFrame + 4], [1, 0], {
          extrapolateLeft: 'clamp',
          extrapolateRight: 'clamp',
        });
        return (
          <div
            key={cue.id}
            style={{
              position: 'absolute',
              top: 248,
              right: 48,
              maxWidth: 420,
              opacity: clamp01(anim.opacity * out),
              transform: anim.transform,
              borderRadius: 24,
              background: isSobrio ? 'rgba(250,249,246,0.97)' : 'rgba(255,255,255,0.97)',
              border: `2px solid ${primary}33`,
              padding: '16px 22px',
              boxShadow: '0 18px 44px rgba(7,22,64,0.22)',
            }}
          >
            <div style={{ fontSize: 14, fontWeight: 800, color: primary, textTransform: 'uppercase', letterSpacing: 0.9 }}>
              {truncateWords(cue.badge || 'EN VIVO', 22)}
            </div>
            <div style={{ fontSize: 24, fontWeight: 800, color: '#0F172A', marginTop: 2 }}>
              {truncateWords(cue.title, 28)}
            </div>
            {cue.kind === 'lot_map' ? (
              <div style={{ display: 'flex', gap: 8, marginTop: 10, flexWrap: 'wrap' }}>
                {(['disponible', 'reservado', 'vendido'] as const).map((st) => (
                  <span
                    key={st}
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 6,
                      background: LOT_STATUS_PALETTE[st].bg,
                      border: `1.5px solid ${LOT_STATUS_PALETTE[st].border}`,
                      color: LOT_STATUS_PALETTE[st].text,
                      borderRadius: 999,
                      padding: '4px 12px',
                      fontSize: 14,
                      fontWeight: 800,
                    }}
                  >
                    <span style={{ width: 9, height: 9, borderRadius: 999, background: LOT_STATUS_PALETTE[st].dot }} />
                    {LOT_STATUS_PALETTE[st].label}
                  </span>
                ))}
              </div>
            ) : cue.subtitle ? (
              <div style={{ fontSize: 16, fontWeight: 600, color: '#475569', marginTop: 3 }}>
                {truncateWords(cue.subtitle, 42)}
              </div>
            ) : null}
          </div>
        );
      })}
    </div>
  );
};

/**
 * SIPLE / Lotificación Semantic Lot-Map Grid Strip (STRICTLY preserves lot status color meaning:
 * Disponible = Green #16A34A, Reservado = Amber #D97706, Vendido = Red #DC2626).
 */
const LotMapSemanticStrip: React.FC<{ items?: LotMapItemProps[]; compact?: boolean }> = ({ items, compact = false }) => {
  const lots: LotMapItemProps[] =
    Array.isArray(items) && items.length > 0
      ? items.slice(0, 6)
      : [
          { code: 'L-101', status: 'disponible' },
          { code: 'L-102', status: 'reservado' },
          { code: 'L-103', status: 'vendido' },
          { code: 'L-104', status: 'disponible' },
          { code: 'L-105', status: 'disponible' },
          { code: 'L-106', status: 'reservado' },
        ];
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: compact ? 8 : 10 }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
        <span style={{ fontSize: compact ? 12 : 15, fontWeight: 800, color: '#0F172A', textTransform: 'uppercase', letterSpacing: 0.6 }}>
          Mapa de lotes en vivo
        </span>
        <div style={{ display: 'flex', gap: compact ? 6 : 10 }}>
          {(['disponible', 'reservado', 'vendido'] as const).map((st) => (
            <span
              key={st}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 5,
                fontSize: compact ? 11 : 13,
                fontWeight: 800,
                color: LOT_STATUS_PALETTE[st].text,
              }}
            >
              <span style={{ width: compact ? 8 : 10, height: compact ? 8 : 10, borderRadius: 999, background: LOT_STATUS_PALETTE[st].dot }} />
              {LOT_STATUS_PALETTE[st].label}
            </span>
          ))}
        </div>
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: compact ? 'repeat(3, 1fr)' : 'repeat(6, 1fr)', gap: compact ? 6 : 10 }}>
        {lots.map((lt) => {
          const st = LOT_STATUS_PALETTE[lt.status] || LOT_STATUS_PALETTE.disponible;
          return (
            <div
              key={lt.code}
              style={{
                borderRadius: compact ? 10 : 14,
                background: st.bg,
                border: `2px solid ${st.border}`,
                padding: compact ? '6px 6px' : '10px 8px',
                textAlign: 'center',
              }}
            >
              <div style={{ fontSize: compact ? 12 : 16, fontWeight: 800, color: '#0F172A', lineHeight: 1.1 }}>{lt.code}</div>
              <div style={{ fontSize: compact ? 9.5 : 11.5, fontWeight: 800, color: st.text, marginTop: 2 }}>{st.label}</div>
            </div>
          );
        })}
      </div>
    </div>
  );
};

function computeKeywordPunch(
  frame: number,
  fps: number,
  off: number,
  words: WordTiming[] | undefined,
  keywords: string[],
  maxPunch = 1.15,
): number {
  let p = 0;
  for (const w of words || []) {
    if (!keywords.some((k) => norm(k) === norm(w.text))) continue;
    const atF = Math.round((w.start + off) * fps) - 2;
    const d = frame - atF;
    if (d >= 0 && d < 22) {
      p += Math.sin((Math.min(d, 6) / 6) * (Math.PI / 2)) * Math.exp(-Math.max(0, d - 6) / 7);
    }
  }
  return Math.min(p, maxPunch);
}

/**
 * Claude Golden Luminous Closing Finale (STANDARD ON 100% OF REELS):
 * Circular iris light-bloom reveal -> radiant white flash synced to chime SFX ->
 * pearl-white canvas (#F7F8FC) with drifting brand light halos & sparkle motes ->
 * crisp large official logo with specular light glint -> bold navy headline ->
 * giant gradient offer callout -> 3 trust pills -> glowing gradient CTA button with continuous diagonal shine!
 */
const LuminousBrandEndCard: React.FC<{
  brand: ReelBrandKitProps;
  kicker?: string;
  headline: string;
  subheadline: string;
  bullets: string[];
  cta: string;
  localFrame: number;
  totalOutroFrames: number;
  fps: number;
  logoScale?: number;
  creativeFinish?: CreativeFinish;
}> = ({ brand, headline, subheadline, cta, localFrame, totalOutroFrames, fps, logoScale = 1, creativeFinish = 'dinamico_comercial' }) => {
  const primary = brand.primary_color || '#0176D3';
  const secondary = brand.secondary_color || '#071640';
  const { grad, orbLeft, orbRight } = buildBrandGradient(primary, secondary, brand.accent_color, brand.name);
  const cleanName = brand.name && brand.name.toLowerCase() !== 'general' ? brand.name : 'Arias CRM';
  const isSobrio = creativeFinish === 'sobrio';
  const isLimpio = creativeFinish === 'limpio';

  // Smooth circular iris wipe reveal (or calm dissolve in Sobrio!)
  const rawBg = interpolate(localFrame, [0, 14], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
  const bg = 1 - Math.pow(1 - rawBg, 3);
  const drift = localFrame / Math.max(1, totalOutroFrames);

  const flashOp = isSobrio
    ? 0
    : localFrame < 5
      ? interpolate(localFrame, [0, 4], [0, isLimpio ? 0.42 : 0.65], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' })
      : interpolate(localFrame, [4, 18], [isLimpio ? 0.42 : 0.65, 0], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });

  const logoSp = spring({ frame: Math.max(0, localFrame - 4), fps, config: { damping: isSobrio ? 20 : 14, mass: 0.8, stiffness: isSobrio ? 105 : 140 } });
  const headOp = interpolate(localFrame, [9, 20], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
  const subOp = interpolate(localFrame, [14, 24], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
  // Exact frame 24 (+0.80s) synchronized 1:1 with build_audio.py CTA_BUTTON_ENTER_OFFSET_S!
  const ctaSp = spring({ frame: Math.max(0, localFrame - CTA_ENTER_LOCAL_FRAME), fps, config: { damping: isSobrio ? 18 : 13, mass: 0.7, stiffness: isSobrio ? 115 : 150 } });
  const ctaPulse = isSobrio ? 1 : 1 + Math.sin(Math.max(0, localFrame - (CTA_ENTER_LOCAL_FRAME + 8)) / 9) * 0.016;

  // Continuous diagonal specular shine sweep across CTA button
  const ctaShine = interpolate(Math.max(0, localFrame - (CTA_ENTER_LOCAL_FRAME + 6)) % 66, [0, 38], [-125, 225], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });
  const logoGlint = interpolate(localFrame, [12, 36], [-160, 680], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });

  const heroScale = Math.max(0.85, Math.min(1.65, Number(logoScale) || 1));

  const sparkles = isSobrio
    ? []
    : [
        { x: 132, y: 290, size: 20, phase: 0 },
        { x: 928, y: 360, size: 24, phase: 1.4 },
        { x: 112, y: 1440, size: 18, phase: 2.8 },
        { x: 942, y: 1380, size: 22, phase: 4.1 },
      ];

  return (
    <AbsoluteFill
      style={{
        opacity: clamp01(rawBg * 1.4),
        ...(isSobrio ? {} : { clipPath: `circle(${bg * 150}% at 50% 60%)` }),
        backgroundColor: isSobrio ? '#FAF9F6' : '#F7F8FC',
        fontFamily: FONT,
        overflow: 'hidden',
        zIndex: 38,
      }}
    >
      {/* Drifting soft brand bokeh light halos (muted in Sobrio for Swiss editorial restraint!) */}
      {!isSobrio && (
        <>
          <div
            style={{
              position: 'absolute',
              width: 940,
              height: 940,
              borderRadius: 470,
              left: -360 + drift * 75,
              top: -260,
              background: `radial-gradient(circle, ${orbLeft}${isLimpio ? '33' : '50'} 0%, ${orbLeft}14 46%, transparent 72%)`,
              filter: 'blur(42px)',
              pointerEvents: 'none',
            }}
          />
          <div
            style={{
              position: 'absolute',
              width: 960,
              height: 960,
              borderRadius: 480,
              right: -390 - drift * 75,
              bottom: -240,
              background: `radial-gradient(circle, ${orbRight}${isLimpio ? '30' : '48'} 0%, ${orbRight}12 46%, transparent 72%)`,
              filter: 'blur(48px)',
              pointerEvents: 'none',
            }}
          />
          <BrandRibbonSvg primary={primary} secondary={secondary} drift={drift * 2} variant="finale" />
        </>
      )}
      {isSobrio && (
        <div
          style={{
            position: 'absolute',
            top: 0,
            left: 0,
            right: 0,
            height: 10,
            background: primary,
          }}
        />
      )}

      {/* Subtle twinkling luminous sparkle stars */}
      {sparkles.map((spItem, si) => {
        const tw = 0.28 + 0.62 * (0.5 + 0.5 * Math.sin(localFrame / 10 + spItem.phase));
        const sc = 0.72 + 0.35 * tw;
        return (
          <svg
            key={si}
            width={spItem.size}
            height={spItem.size}
            viewBox="0 0 24 24"
            style={{
              position: 'absolute',
              left: spItem.x,
              top: spItem.y,
              opacity: tw * headOp,
              transform: `scale(${sc}) rotate(${localFrame * 0.7}deg)`,
              pointerEvents: 'none',
            }}
          >
            <path
              d="M12 1 L14.6 9.4 L23 12 L14.6 14.6 L12 23 L9.4 14.6 L1 12 L9.4 9.4 Z"
              fill={si % 2 === 0 ? orbLeft : orbRight}
            />
          </svg>
        );
      })}

      {/* Center Luminous Composition — Simplified so Brand Logo + CTA read immediately on mobile */}
      <AbsoluteFill
        style={{
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          padding: '0 72px 24px',
          textAlign: 'center',
          gap: 38,
        }}
      >
        {/* 1. Prominent Proportional Official Brand Logo (or crisp wordmark if tenant has no logo yet) */}
        <div
          style={{
            position: 'relative',
            overflow: 'hidden',
            padding: '22px 44px',
            borderRadius: 36,
            opacity: clamp01(logoSp * 1.3),
            transform: `scale(${(0.84 + 0.16 * logoSp) * heroScale})`,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          {brand.logo_data_url ? (
            <Img
              src={brand.logo_data_url}
              style={{
                height: 138,
                maxWidth: 740,
                objectFit: 'contain',
                display: 'block',
                filter: 'drop-shadow(0 12px 28px rgba(7, 22, 64, 0.12))',
              }}
            />
          ) : (
            <GradText
              gradient={grad}
              style={{
                fontSize: 84,
                fontWeight: 800,
                letterSpacing: -2,
                textTransform: 'uppercase',
                display: 'inline-block',
              }}
            >
              {cleanName.replace(/\biclesia\s+ai\b/i, 'Iclesia')}
            </GradText>
          )}
          <div
            style={{
              position: 'absolute',
              top: -30,
              left: logoGlint,
              width: 110,
              height: 240,
              transform: 'rotate(22deg)',
              background: 'linear-gradient(90deg, transparent, rgba(255,255,255,0.88), transparent)',
              pointerEvents: 'none',
            }}
          />
        </div>

        {/* 2. Subtle Brand Accent Divider + Optional Short 1-Line Context Phrase (never competes with Logo + CTA!) */}
        <div
          style={{
            width: 96,
            height: 6,
            borderRadius: 999,
            background: grad,
            opacity: headOp,
            transform: `scaleX(${headOp})`,
          }}
        />
        {(() => {
          const cleanTagline = String(brand.tagline || subheadline || '').trim();
          const ctaNorm = norm(cta);
          const brandNorm = norm(cleanName);
          // Show concise tagline ONLY if it fits completely (≤ 64 chars) without chopping mid-sentence!
          const shortTag =
            cleanTagline &&
            cleanTagline.length <= 64 &&
            norm(cleanTagline) !== ctaNorm &&
            norm(cleanTagline) !== brandNorm
              ? cleanTagline
              : '';
          if (!shortTag) return null;
          return (
            <div
              style={{
                fontSize: 34,
                fontWeight: 600,
                lineHeight: 1.3,
                color: '#334155',
                maxWidth: 780,
                opacity: subOp,
                transform: `translateY(${(1 - subOp) * 16}px)`,
              }}
            >
              {shortTag}
            </div>
          );
        })()}

        {/* 3. Unmistakable Hero Gradient CTA Pill Button (allows crisp 2-line mobile wrap with specular shine!) */}
        {(() => {
          const endCtaText = truncateWords(cta || brand.default_cta || 'Solicite una demo', 48);
          const isMultiLineCta = endCtaText.length > 22;
          const endCtaFont = endCtaText.length > 36 ? 36 : isMultiLineCta ? 42 : 46;
          const endCtaPad = isMultiLineCta ? '30px 52px' : '30px 68px';
          return (
            <div
              style={{
                position: 'relative',
                overflow: 'hidden',
                marginTop: 8,
                background: grad,
                borderRadius: isMultiLineCta ? 40 : 999,
                padding: endCtaPad,
                maxWidth: isMultiLineCta ? 820 : 900,
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 22,
                boxShadow: `0 24px 58px ${primary}5A, 0 0 0 3px rgba(255,255,255,0.68) inset`,
                opacity: clamp01(ctaSp * 1.4),
                transform: `scale(${(0.72 + 0.28 * ctaSp) * ctaPulse})`,
              }}
            >
              <span
                style={{
                  fontSize: endCtaFont,
                  fontWeight: 800,
                  color: '#FFFFFF',
                  letterSpacing: -0.2,
                  textTransform: 'uppercase',
                  lineHeight: 1.18,
                  textAlign: 'center',
                  whiteSpace: 'normal',
                  wordBreak: 'normal',
                  overflowWrap: 'break-word',
                  textWrap: 'balance',
                  maxWidth: 640,
                }}
              >
                {endCtaText}
              </span>
              <span
                style={{
                  width: 52,
                  height: 52,
                  borderRadius: 999,
                  background: 'rgba(255,255,255,0.22)',
                  border: '2px solid rgba(255,255,255,0.84)',
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  color: '#FFFFFF',
                  fontSize: 30,
                  fontWeight: 800,
                  flexShrink: 0,
                }}
              >
                →
              </span>
              <div
                style={{
                  position: 'absolute',
                  top: -20,
                  bottom: -20,
                  width: 110,
                  left: `${ctaShine}%`,
                  transform: 'skewX(-20deg)',
                  background: 'linear-gradient(90deg, transparent, rgba(255,255,255,0.46), transparent)',
                  pointerEvents: 'none',
                }}
              />
            </div>
          );
        })()}
      </AbsoluteFill>

      {/* Radiant white light-bloom flash peaking right as the luminous audio chime plays */}
      {flashOp > 0.01 && (
        <AbsoluteFill
          style={{
            opacity: flashOp,
            pointerEvents: 'none',
            background: `radial-gradient(circle at 50% 52%, rgba(255,255,255,0.96) 0%, rgba(255,255,255,0.45) 45%, transparent 78%)`,
          }}
        />
      )}
    </AbsoluteFill>
  );
};

/**
 * Claude Signature White Floating Opening Hook Pill (clean luminous card — NEVER dark/heavy, NEVER covers faces!)
 */
const LuminousHookPill: React.FC<{
  brand: ReelBrandKitProps;
  kicker: string;
  lines: [string, string];
  frame: number;
  hookEndFrame: number;
  fps: number;
  bottom?: number;
}> = ({ brand, kicker, lines, frame, hookEndFrame, fps, bottom = 220 }) => {
  if (frame > hookEndFrame + 6) return null;
  const primary = brand.primary_color || '#0176D3';
  const secondary = brand.secondary_color || '#071640';
  const { grad } = buildBrandGradient(primary, secondary, brand.accent_color, brand.name);
  const inS = spring({ frame, fps, config: { damping: 15, mass: 0.72, stiffness: 145 } });
  const out = interpolate(frame, [hookEndFrame - 9, hookEndFrame], [1, 0], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });
  const shineX = interpolate(frame, [10, 38], [-120, 220], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
  const line1 = String(lines[0] || '').trim();
  const line2 = String(lines[1] || '').trim();
  const maxLen = Math.max(line1.length, line2.length, 10);
  const isNaturalQuestion = line1.includes('¿') || line2.includes('?');
  const fontSize = Math.min(isNaturalQuestion ? 60 : 70, Math.max(40, Math.floor(880 / (maxLen * 0.58))));

  return (
    <div
      style={{
        position: 'absolute',
        left: 56,
        right: 56,
        bottom,
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        gap: 14,
        opacity: clamp01(inS * out),
        transform: `translateY(${(1 - inS) * 36}px) scale(${0.88 + 0.12 * inS})`,
        zIndex: 26,
        pointerEvents: 'none',
      }}
    >
      <div
        style={{
          display: 'inline-flex',
          alignItems: 'center',
          gap: 10,
          background: grad,
          color: '#FFFFFF',
          padding: '10px 28px',
          borderRadius: 999,
          fontSize: 22,
          fontWeight: 800,
          letterSpacing: 1.1,
          textTransform: 'uppercase',
          boxShadow: `0 12px 30px ${primary}66`,
          border: '2px solid rgba(255,255,255,0.85)',
        }}
      >
        <span style={{ width: 10, height: 10, borderRadius: 999, background: '#FFFFFF', display: 'inline-block' }} />
        {truncateWords(kicker, 36)}
      </div>

      <div
        style={{
          position: 'relative',
          overflow: 'hidden',
          width: '100%',
          background: 'rgba(255, 255, 255, 0.95)',
          borderRadius: 40,
          padding: '36px 46px 40px',
          boxShadow: '0 24px 62px rgba(7, 22, 64, 0.28), inset 0 2px 0 rgba(255,255,255,1)',
          border: '2px solid rgba(255,255,255,0.96)',
          textAlign: 'center',
        }}
      >
        <div
          style={{
            position: 'absolute',
            top: 0,
            left: 0,
            right: 0,
            height: 8,
            background: grad,
          }}
        />
        <div
          style={{
            fontSize,
            fontWeight: 800,
            lineHeight: 1.12,
            letterSpacing: isNaturalQuestion ? -1.1 : -1.6,
            color: '#071640',
            textTransform: isNaturalQuestion ? 'none' : 'uppercase',
          }}
        >
          {line1}
        </div>
        {line2 && (
          <div style={{ marginTop: 6 }}>
            <GradText
              gradient={grad}
              style={{
                fontSize,
                fontWeight: 800,
                lineHeight: 1.12,
                letterSpacing: isNaturalQuestion ? -1.1 : -1.6,
                textTransform: isNaturalQuestion ? 'none' : 'uppercase',
                display: 'inline-block',
              }}
            >
              {line2}
            </GradText>
          </div>
        )}
        <div
          style={{
            position: 'absolute',
            top: -20,
            bottom: -20,
            width: 110,
            left: `${shineX}%`,
            transform: 'skewX(-20deg)',
            background: 'linear-gradient(90deg, transparent, rgba(255,255,255,0.65), transparent)',
            pointerEvents: 'none',
          }}
        />
      </div>
    </div>
  );
};

const BrandRibbonSvg: React.FC<{ primary: string; secondary: string; drift?: number; variant?: 'corner' | 'finale' }> = ({
  primary,
  secondary,
  drift = 0,
  variant = 'corner',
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
        <stop offset="0%" stopColor={liftAccentForDarkVideo(primary)} />
        <stop offset="52%" stopColor={primary} />
        <stop offset="100%" stopColor={secondary} />
      </linearGradient>
    </defs>
    {variant === 'finale' ? (
      <>
        <path d="M 460 0 C 680 135, 895 245, 1080 390 L 1080 0 Z" fill="url(#brandSwoosh)" opacity="0.88" />
        <path d="M 610 0 C 785 100, 945 185, 1080 280 L 1080 0 Z" fill="#FFFFFF" opacity="0.16" />
      </>
    ) : (
      <>
        <path d="M 610 0 C 770 105, 935 190, 1080 295 L 1080 0 Z" fill="url(#brandSwoosh)" opacity="0.86" />
        <path d="M 730 0 C 855 72, 972 135, 1080 198 L 1080 0 Z" fill="#FFFFFF" opacity="0.18" />
      </>
    )}
  </svg>
);

const OpeningLightWipe: React.FC<{ primary: string; secondary: string; frame: number }> = ({
  primary,
  secondary,
  frame,
}) => {
  if (frame > 22) return null;
  const p = interpolate(frame, [0, 19], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
  const ease = 1 - Math.pow(1 - p, 3);
  const sweepX = -320 + ease * 1950;
  const fade = interpolate(frame, [13, 21], [1, 0], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
  const brightPrimary = liftAccentForDarkVideo(primary);
  return (
    <AbsoluteFill style={{ pointerEvents: 'none', opacity: fade, overflow: 'hidden' }}>
      <div
        style={{
          position: 'absolute',
          top: -260,
          left: sweepX,
          width: 440,
          height: 2500,
          transform: 'rotate(16deg)',
          background: `linear-gradient(90deg, transparent 0%, ${secondary}88 18%, ${primary}E6 45%, ${brightPrimary}F2 64%, rgba(255,255,255,0.92) 78%, transparent 100%)`,
          boxShadow: `0 0 90px ${brightPrimary}AA`,
        }}
      />
    </AbsoluteFill>
  );
};

const TopProgressBar: React.FC<{ primary: string; frame: number; durationInFrames: number }> = ({
  primary,
  frame,
  durationInFrames,
}) => {
  const pct = clamp01(frame / Math.max(1, durationInFrames - 1)) * 100;
  const brightPrimary = liftAccentForDarkVideo(primary);
  return (
    <div
      style={{
        position: 'absolute',
        top: 0,
        left: 0,
        right: 0,
        height: 7,
        background: 'rgba(255,255,255,0.22)',
        zIndex: 40,
        pointerEvents: 'none',
      }}
    >
      <div
        style={{
          width: `${pct}%`,
          height: '100%',
          background: `linear-gradient(90deg, ${primary} 0%, ${brightPrimary} 78%, #FFFFFF 100%)`,
          boxShadow: `0 0 14px ${brightPrimary}CC`,
        }}
      />
    </div>
  );
};

function resolveLogoPositionStyle(
  pos: LogoPosition | undefined,
  fallback: LogoPosition,
  isBottomSafe = true,
): React.CSSProperties {
  const p = pos || fallback;
  const topY = 82;
  const bottomY = isBottomSafe ? 124 : 96;
  if (p === 'top-center') {
    return { position: 'absolute', top: topY, left: 0, right: 0, display: 'flex', justifyContent: 'center' };
  }
  if (p === 'top-right') {
    return { position: 'absolute', top: topY, right: 56, display: 'flex', justifyContent: 'flex-end' };
  }
  if (p === 'bottom-left') {
    return { position: 'absolute', bottom: bottomY, left: 56, display: 'flex', justifyContent: 'flex-start' };
  }
  if (p === 'bottom-right') {
    return { position: 'absolute', bottom: bottomY, right: 56, display: 'flex', justifyContent: 'flex-end' };
  }
  return { position: 'absolute', top: topY, left: 56, display: 'flex', justifyContent: 'flex-start' };
}

const BrandPill: React.FC<{
  brand: ReelBrandKitProps;
  opacity: number;
  translateY?: number;
  logoPosition?: LogoPosition;
  logoScale?: number;
  defaultPosition?: LogoPosition;
  mode?: 'pill' | 'white_floating';
  subtle?: boolean;
}> = ({
  brand,
  opacity,
  translateY = 0,
  logoPosition,
  logoScale = 1,
  defaultPosition = 'top-left',
  mode = 'pill',
  subtle = false,
}) => {
  const rawName = brand.name && brand.name.toLowerCase() !== 'general' ? brand.name : 'Arias CRM';
  const cleanName = rawName.replace(/\biclesia\s+ai\b/i, 'Iclesia');
  const baseScale = Math.max(0.75, Math.min(1.8, Number(logoScale) || 1));
  const clampedScale = subtle ? baseScale * 0.80 : baseScale;
  const effectiveOpacity = subtle ? opacity * 0.86 : opacity;
  const posStyle = resolveLogoPositionStyle(logoPosition, defaultPosition, true);
  const originX = (logoPosition || defaultPosition).includes('right')
    ? 'right'
    : (logoPosition || defaultPosition) === 'top-center'
      ? 'center'
      : 'left';
  const originY = (logoPosition || defaultPosition).startsWith('bottom') ? 'bottom' : 'top';

  if (mode === 'white_floating') {
    const hasNativeWhite = Boolean(brand.logo_white_data_url);
    const src = brand.logo_white_data_url || brand.logo_data_url;
    return (
      <div
        style={{
          ...posStyle,
          opacity: effectiveOpacity,
          zIndex: 32,
          pointerEvents: 'none',
        }}
      >
        <div
          style={{
            transform: `translateY(${translateY}px) scale(${clampedScale})`,
            transformOrigin: `${originX} ${originY}`,
            filter: 'drop-shadow(0 6px 18px rgba(0,0,0,0.42))',
          }}
        >
          {src ? (
            <Img
              src={src}
              style={{
                height: subtle ? 48 : 66,
                maxWidth: subtle ? 260 : 360,
                objectFit: 'contain',
                opacity: 0.98,
                ...(hasNativeWhite ? {} : { filter: 'brightness(0) invert(1)' }),
              }}
            />
          ) : (
            <div
              style={{
                fontFamily: FONT,
                fontSize: subtle ? 30 : 40,
                fontWeight: 800,
                letterSpacing: 2.2,
                color: '#FFFFFF',
                textTransform: 'uppercase',
              }}
            >
              {cleanName}
            </div>
          )}
        </div>
      </div>
    );
  }

  return (
    <div style={{ ...posStyle, opacity: effectiveOpacity, zIndex: 32, pointerEvents: 'none' }}>
      <div
        style={{
          transform: `translateY(${translateY}px) scale(${clampedScale})`,
          transformOrigin: `${originX} ${originY}`,
          background: subtle ? 'rgba(255,255,255,0.88)' : 'rgba(255,255,255,0.97)',
          borderRadius: 999,
          padding: subtle ? '10px 22px' : '15px 32px',
          display: 'flex',
          alignItems: 'center',
          gap: 10,
          boxShadow: subtle
            ? '0 8px 22px rgba(15, 23, 42, 0.16), inset 0 1px 0 rgba(255,255,255,0.9)'
            : '0 14px 36px rgba(15, 23, 42, 0.24), inset 0 1px 0 rgba(255,255,255,1)',
          border: `2px solid ${brand.primary_color}26`,
          maxWidth: subtle ? 300 : 440,
        }}
      >
        {brand.logo_data_url ? (
          <Img
            src={brand.logo_data_url}
            style={{
              height: subtle ? 38 : 54,
              maxWidth: subtle ? 220 : 330,
              objectFit: 'contain',
              display: 'block',
            }}
          />
        ) : (
          <span
            style={{
              fontFamily: FONT,
              fontWeight: 800,
              fontSize: subtle ? 22 : 28,
              letterSpacing: -0.4,
              color: brand.secondary_color,
              whiteSpace: 'nowrap',
            }}
          >
            {cleanName}
          </span>
        )}
      </div>
    </div>
  );
};

function resolveFallbackWorkflowSteps(
  brandName: string,
  contextText: string,
  bullets: string[] = [],
): { demoTitle: string; demoBadge: string; steps: Array<{ label: string; detail: string; status_badge: string }> } {
  const cleanName = String(brandName || 'Arias CRM')
    .replace(/\biclesia\s+ai\b/gi, 'Iclesia')
    .replace(/\biclesia\b/gi, 'Iclesia');
  const hay = `${cleanName} ${contextText}`.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  const isChurch = /\b(iglesia|iclesia|church|ministerio|pastor|comunidad|culto|diezmo|congregacion)\b/.test(hay);
  const isHealth = /\b(clinica|medico|doctor|dental|dentista|farmacia|salud|paciente)\b/.test(hay);
  const isErp = /\b(erp|pos|inventario|existencia|stock|bodega|dte|hacienda|factura|caja|ventas)\b/.test(hay);

  if (isChurch) {
    return {
      demoBadge: `ASÍ LO RESUELVE ${cleanName.toUpperCase()}`,
      demoTitle: 'Asignación de turnos para el domingo',
      steps: [
        { label: 'Turno · Alabanza y Sonido', detail: 'Confirmado desde el celular', status_badge: 'Confirmado' },
        { label: 'Turno · Ujieres y Bienvenida', detail: 'Horario claro para todo el equipo', status_badge: 'Asignado' },
        { label: 'Turno · Ministerio Infantil', detail: 'Relevo rápido sin mensajes sueltos', status_badge: 'Cubierto' },
      ],
    };
  }
  if (isErp) {
    return {
      demoBadge: `ASÍ LO RESUELVE ${cleanName.toUpperCase()}`,
      demoTitle: 'Consulta de existencia y emisión DTE',
      steps: [
        { label: '1. Consultar existencia real', detail: 'Disponibilidad por bodega al instante', status_badge: 'Disponible' },
        { label: '2. Registrar venta exacta', detail: 'Descuento automático de inventario', status_badge: 'Verificado' },
        { label: '3. Emitir factura DTE', detail: 'Documento tributario validado al momento', status_badge: 'DTE emitido' },
      ],
    };
  }
  if (isHealth) {
    return {
      demoBadge: `ASÍ LO RESUELVE ${cleanName.toUpperCase()}`,
      demoTitle: 'Agenda clínica y atención ordenada',
      steps: [
        { label: 'Confirmación de citas', detail: 'Recordatorio claro antes de cada consulta', status_badge: 'Confirmada' },
        { label: 'Expediente en pantalla', detail: 'Historial del paciente listo al instante', status_badge: 'Al día' },
        { label: 'Seguimiento oportuno', detail: 'Próxima visita agendada sin olvidar', status_badge: 'Agendada' },
      ],
    };
  }
  return {
    demoBadge: `ASÍ LO RESUELVE ${cleanName.toUpperCase()}`,
    demoTitle: `Así funciona ${cleanName} paso a paso`,
    steps: [
      { label: truncateWords(bullets[0] || 'Orden operativo inmediato', 38), detail: 'Proceso centralizado para todo el equipo', status_badge: 'Activo' },
      { label: truncateWords(bullets[1] || 'Ejecución guiada sin errores', 38), detail: 'Información verificada en tiempo real', status_badge: 'Verificado' },
      { label: truncateWords(bullets[2] || 'Control claro antes del cierre', 38), detail: 'Seguimiento ordenado todos los días', status_badge: 'Listo' },
    ],
  };
}

interface ResolvedFocusHighlightItem {
  hl: SceneFocusHighlight;
  startFrame: number;
  endFrame: number;
}

function collectEnabledFocusHighlights(
  sceneDirectives?: ReelSceneDirectiveProps[],
  topLevel?: SceneFocusHighlight[],
): SceneFocusHighlight[] {
  const fromScenes: SceneFocusHighlight[] = [];
  const offScenes = new Set<number>();
  if (Array.isArray(sceneDirectives)) {
    for (const d of sceneDirectives) {
      if (d?.focus_highlight_mode === 'off') {
        offScenes.add(Number(d.index) || 0);
        continue;
      }
      if (Array.isArray(d?.focus_highlights)) {
        for (const h of d.focus_highlights) {
          if (h && h.enabled !== false) fromScenes.push(h);
        }
      }
    }
  }
  const source = fromScenes.length > 0 ? fromScenes : Array.isArray(topLevel) ? topLevel : [];
  return source
    .filter((h) => h && h.enabled !== false && !offScenes.has(Number(h.scene_index) || 0))
    .slice()
    .sort((a, b) => (a.scene_index - b.scene_index) || ((a.order || 1) - (b.order || 1)));
}

function findMultiWordTriggerFrame(
  triggerPhrase: string | null | undefined,
  words: WordTiming[],
  sceneIdx0: number,
  off: number,
  fps: number,
): number | null {
  const raw = String(triggerPhrase || '').trim();
  if (!raw || !Array.isArray(words) || words.length === 0) return null;
  const tokens = raw
    .split(/\s+/)
    .map((t) => norm(t))
    .filter(Boolean);
  if (tokens.length === 0) return null;

  const searchBuckets = [
    words.filter((w) => w.s === sceneIdx0),
    words.filter((w) => w.s >= 1 && w.s < Math.max(2, (words[words.length - 1]?.s ?? 1))),
  ];

  for (const bucket of searchBuckets) {
    if (bucket.length === 0) continue;
    if (tokens.length >= 2) {
      const mLen = tokens.length;
      for (let i = 0; i <= bucket.length - mLen; i++) {
        let matched = true;
        for (let j = 0; j < mLen; j++) {
          const wn = norm(bucket[i + j].text);
          const pt = tokens[j];
          if (wn !== pt && !(pt.length >= 4 && wn.startsWith(pt.slice(0, Math.min(pt.length, 6))))) {
            matched = false;
            break;
          }
        }
        if (matched) {
          return Math.max(0, Math.round((bucket[i].start + off) * fps));
        }
      }
    }
    const exactSingle = bucket.find(
      (w) => norm(w.text) === norm(raw) || (tokens.length === 1 && norm(w.text) === tokens[0]),
    );
    if (exactSingle) return Math.max(0, Math.round((exactSingle.start + off) * fps));

    const keyTok = tokens[tokens.length - 1];
    const stem = keyTok.length >= 5 ? keyTok.slice(0, 6) : keyTok;
    if (stem.length >= 4) {
      const partial = bucket.find((w) => {
        const wn = norm(w.text);
        return wn.startsWith(stem) || (wn.length >= 5 && stem.startsWith(wn.slice(0, 5)));
      });
      if (partial) return Math.max(0, Math.round((partial.start + off) * fps));
    }
  }
  return null;
}

function resolveRealScreenWindowAndTimeline(params: {
  timings: ReelCompositionProps['timings'];
  fps: number;
  hookEndFrame: number;
  outroStartFrame: number;
  sceneDirectives?: ReelSceneDirectiveProps[];
  focusHighlights?: SceneFocusHighlight[];
}): {
  stageStartFrame: number;
  stageEndFrame: number;
  items: ResolvedFocusHighlightItem[];
} {
  const { timings, fps, hookEndFrame, outroStartFrame, sceneDirectives, focusHighlights } = params;
  const off = timings.offset ?? 0.25;
  const sents = timings.sentences || [];
  const words = timings.words || [];
  const list = collectEnabledFocusHighlights(sceneDirectives, focusHighlights);

  let stageStartFrame = hookEndFrame + Math.round(Math.max(24, outroStartFrame - hookEndFrame) * 0.2);
  if (list.length > 0 && sents.length > 0) {
    const firstSceneIdx0 = Math.max(0, Math.min(sents.length - 1, (list[0].scene_index || 2) - 1));
    const sStart = Math.round(((sents[firstSceneIdx0]?.start ?? 0) + off) * fps);
    stageStartFrame = Math.max(hookEndFrame - 2, Math.min(outroStartFrame - 30, sStart - 4));
  }
  const stageEndFrame = Math.max(stageStartFrame + 24, outroStartFrame - 4);
  const stageSpan = Math.max(24, stageEndFrame - stageStartFrame);

  const rawStarts: number[] = [];
  list.forEach((hl, idx) => {
    const scIdx0 = Math.max(0, (hl.scene_index || 1) - 1);
    const sentStartF =
      sents[scIdx0] !== undefined
        ? Math.max(stageStartFrame, Math.round((sents[scIdx0].start + off) * fps))
        : stageStartFrame;
    let startF: number | null = null;
    if (typeof hl.start_offset_ms === 'number' && Number.isFinite(hl.start_offset_ms) && hl.start_offset_ms >= 0) {
      startF = sentStartF + Math.round((hl.start_offset_ms / 1000) * fps);
    } else {
      startF = findMultiWordTriggerFrame(hl.trigger_word, words, scIdx0, off, fps);
    }
    if (startF === null) {
      const slotW = Math.max(14, Math.floor((stageSpan - 8) / Math.max(1, list.length)));
      startF = stageStartFrame + 6 + idx * slotW;
    }
    const prev = idx > 0 ? rawStarts[idx - 1] : stageStartFrame - 10;
    const clamped = Math.max(stageStartFrame + 2, Math.min(stageEndFrame - 10, Math.max(prev + 10, startF)));
    rawStarts.push(clamped);
  });

  const items: ResolvedFocusHighlightItem[] = list.map((hl, idx) => ({
    hl,
    startFrame: rawStarts[idx],
    endFrame: idx + 1 < rawStarts.length ? rawStarts[idx + 1] : stageEndFrame,
  }));

  return { stageStartFrame, stageEndFrame, items };
}

/**
 * Reusable Animated Focus Border (v5.3):
 * Draws an animated SVG perimeter trace + luminous Brand Kit outer glow + crisp corner brackets.
 * Compensates stroke width by `cameraScale` so borders remain razor-sharp at 1x or 3.6x zoom!
 * Used identically on BOTH user-uploaded real captures AND illustrated WorkflowDemoPanels.
 */
const AnimatedBrandFocusBorder: React.FC<{
  width: number;
  height: number;
  color: string;
  localFrame: number;
  fps: number;
  cameraScale?: number;
  borderStyle?: 'trace_glow' | 'pulse_frame' | 'corner_brackets';
  radiusPx?: number;
}> = ({
  width,
  height,
  color,
  localFrame,
  fps,
  cameraScale = 1,
  borderStyle = 'trace_glow',
  radiusPx = 18,
}) => {
  const safeScale = Math.max(0.5, cameraScale);
  const drawProg = interpolate(localFrame, [0, 7], [0.28, 1], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });
  const easeDraw = 1 - Math.pow(1 - drawProg, 3);
  const pulse = 0.85 + 0.15 * Math.sin(localFrame / 5.5);
  const enterPop = spring({ frame: Math.max(0, localFrame), fps, config: { damping: 16, stiffness: 240 } });

  const strokeW = Math.max(1.8, 6.8 / safeScale);
  const glowBlur = Math.max(4, 14 / safeScale);
  const rad = Math.min(Math.max(4, radiusPx / safeScale), width / 3, height / 3);
  const pad = strokeW * 0.6;
  const rx = Math.max(1, width - pad * 2);
  const ry = Math.max(1, height - pad * 2);
  const perim = 2 * (rx + ry);
  const cornerLen = Math.min(rx * 0.24, ry * 0.34, 24 / safeScale);
  const cornerStroke = Math.max(2.2, 8.2 / safeScale);

  return (
    <svg
      width={width}
      height={height}
      viewBox={`0 0 ${width} ${height}`}
      style={{
        position: 'absolute',
        inset: 0,
        overflow: 'visible',
        pointerEvents: 'none',
        filter: `drop-shadow(0 0 ${glowBlur}px ${color}B8)`,
        opacity: clamp01(enterPop * 1.25),
      }}
    >
      <rect
        x={pad}
        y={pad}
        width={rx}
        height={ry}
        rx={rad}
        ry={rad}
        fill="none"
        stroke={color}
        strokeWidth={strokeW * 1.9}
        opacity={0.22 * pulse * easeDraw}
      />
      {borderStyle !== 'corner_brackets' && (
        <rect
          x={pad}
          y={pad}
          width={rx}
          height={ry}
          rx={rad}
          ry={rad}
          fill="none"
          stroke={color}
          strokeWidth={strokeW}
          strokeLinecap="round"
          strokeLinejoin="round"
          strokeDasharray={borderStyle === 'pulse_frame' ? undefined : perim}
          strokeDashoffset={borderStyle === 'pulse_frame' ? 0 : perim * (1 - easeDraw)}
          opacity={borderStyle === 'pulse_frame' ? 0.8 + 0.2 * pulse : 1}
        />
      )}
      {borderStyle === 'trace_glow' && (
        <rect
          x={pad}
          y={pad}
          width={rx}
          height={ry}
          rx={rad}
          ry={rad}
          fill="none"
          stroke="#FFFFFF"
          strokeWidth={Math.max(0.8, strokeW * 0.26)}
          strokeLinecap="round"
          strokeDasharray={`${Math.max(12, perim * 0.14)} ${perim}`}
          strokeDashoffset={perim * (1 - ((localFrame * 0.045) % 1))}
          opacity={0.78 * easeDraw}
        />
      )}
      <g
        stroke={color}
        strokeWidth={cornerStroke}
        strokeLinecap="round"
        fill="none"
        opacity={clamp01(easeDraw * 1.15)}
      >
        <path d={`M ${pad} ${pad + cornerLen} L ${pad} ${pad} L ${pad + cornerLen} ${pad}`} />
        <path d={`M ${width - pad - cornerLen} ${pad} L ${width - pad} ${pad} L ${width - pad} ${pad + cornerLen}`} />
        <path d={`M ${pad} ${height - pad - cornerLen} L ${pad} ${height - pad} L ${pad + cornerLen} ${height - pad}`} />
        <path
          d={`M ${width - pad - cornerLen} ${height - pad} L ${width - pad} ${height - pad} L ${width - pad} ${height - pad - cornerLen}`}
        />
      </g>
    </svg>
  );
};

/**
 * Single-Copy Real Screenshot Sequential Spotlight Stage (v5.3):
 * Displays EXACTLY ONE clean copy of the user's real uploaded screenshot (ZERO duplicate background!)
 * with smooth spring-eased camera zoom & pan to each sequentially spoken UI element
 * sized large enough to read effortlessly on any smartphone screen.
 */
const RealScreenSpotlightStage: React.FC<{
  brand: ReelBrandKitProps;
  workflowDemo: ReelWorkflowDemoProps;
  frame: number;
  fps: number;
  stageStartFrame: number;
  stageEndFrame: number;
  items: ResolvedFocusHighlightItem[];
  logoPosition?: LogoPosition;
  logoScale?: number;
}> = ({
  brand,
  workflowDemo,
  frame,
  fps,
  stageStartFrame,
  stageEndFrame,
  items,
  logoPosition,
  logoScale,
}) => {
  const realScreenUrl = workflowDemo.real_screen_data_url;
  if (!realScreenUrl) return null;

  const enterOp = interpolate(frame, [stageStartFrame - 4, stageStartFrame + 6], [0, 1], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });
  const exitOp = interpolate(frame, [stageEndFrame - 6, stageEndFrame + 4], [1, 0], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });
  const stageOp = clamp01(Math.min(enterOp, exitOp));
  if (stageOp <= 0.01) return null;

  const primary = brand.primary_color || '#BE0429';
  const secondary = brand.secondary_color || '#0F172A';
  const { grad, orbLeft, orbRight } = buildBrandGradient(primary, secondary, brand.accent_color, brand.name);
  const cleanName = (brand.name && brand.name.toLowerCase() !== 'general' ? brand.name : 'Arias CRM')
    .replace(/\biclesia\s+ai\b/i, 'Iclesia');

  const vpW = 1024;
  const vpH = 1040;
  const natW = workflowDemo.real_screen_size?.width || 1600;
  const natH = workflowDemo.real_screen_size?.height || 757;
  const natAR = Math.max(0.45, Math.min(3.5, natW / Math.max(1, natH)));

  const planeW = vpW;
  const planeH = Math.round(planeW / natAR);

  let activeIdx = -1;
  for (let i = 0; i < items.length; i++) {
    if (frame >= items[i].startFrame) activeIdx = i;
  }

  const computePose = (hl: SceneFocusHighlight | null): { tx: number; ty: number; scale: number } => {
    if (!hl || hl.zoom_pan === false) {
      const baseScale = planeH < vpH * 0.62 ? Math.min(1.55, (vpH * 0.66) / Math.max(1, planeH)) : 1.0;
      const scW = planeW * baseScale;
      const scH = planeH * baseScale;
      const tx = scW > vpW ? -(scW - vpW) * 0.5 : (vpW - scW) * 0.5;
      const ty = scH > vpH ? 0 : (vpH - scH) * 0.5;
      return { tx, ty, scale: baseScale };
    }

    const boxW = (hl.zone.w / 100) * planeW;
    const boxH = (hl.zone.h / 100) * planeH;
    const autoScale = Math.max(
      1.35,
      Math.min(3.65, Math.min((vpW * 0.78) / Math.max(30, boxW), (vpH * 0.44) / Math.max(24, boxH))),
    );
    const scale =
      typeof hl.zoom_scale === 'number' && Number.isFinite(hl.zoom_scale) && hl.zoom_scale >= 1.0
        ? Math.max(1.0, Math.min(4.0, hl.zoom_scale))
        : autoScale;

    const cx = ((hl.zone.x + hl.zone.w / 2) / 100) * planeW;
    const cy = ((hl.zone.y + hl.zone.h / 2) / 100) * planeH;
    const scW = planeW * scale;
    const scH = planeH * scale;

    const rawTx = vpW / 2 - cx * scale;
    const rawTy = vpH * 0.46 - cy * scale;
    const tx = scW > vpW ? Math.max(vpW - scW, Math.min(0, rawTx)) : (vpW - scW) / 2;
    const ty = scH > vpH ? Math.max(vpH - scH, Math.min(0, rawTy)) : (vpH - scH) / 2;
    return { tx, ty, scale };
  };

  const overviewPose = computePose(null);
  let cam = overviewPose;
  if (activeIdx >= 0) {
    const curItem = items[activeIdx];
    const fromPose = activeIdx === 0 ? overviewPose : computePose(items[activeIdx - 1].hl);
    const toPose = computePose(curItem.hl);
    const glideLocal = Math.max(0, frame - curItem.startFrame);
    const tGlide = spring({ frame: glideLocal, fps, config: { damping: 20, mass: 0.62, stiffness: 230 } });
    const easeT = clamp01(tGlide);
    cam = {
      tx: fromPose.tx + (toPose.tx - fromPose.tx) * easeT,
      ty: fromPose.ty + (toPose.ty - fromPose.ty) * easeT,
      scale: fromPose.scale + (toPose.scale - fromPose.scale) * easeT,
    };
  }

  const activeItem = activeIdx >= 0 ? items[activeIdx] : null;
  const activeBox = activeItem
    ? {
        x: (activeItem.hl.zone.x / 100) * planeW,
        y: (activeItem.hl.zone.y / 100) * planeH,
        w: (activeItem.hl.zone.w / 100) * planeW,
        h: (activeItem.hl.zone.h / 100) * planeH,
      }
    : null;
  const activeLocalF = activeItem ? Math.max(0, frame - activeItem.startFrame) : 0;
  const dimOp = activeItem
    ? interpolate(activeLocalF, [0, 8], [0, 0.28], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' })
    : 0;

  return (
    <AbsoluteFill
      style={{
        opacity: stageOp,
        background: 'linear-gradient(180deg, #FAF8F8 0%, #F1F5F9 100%)',
        zIndex: 33,
        fontFamily: FONT,
        overflow: 'hidden',
      }}
    >
      <div
        style={{
          position: 'absolute',
          left: -180,
          top: -120,
          width: 580,
          height: 580,
          borderRadius: 999,
          background: `radial-gradient(circle, ${orbLeft}22 0%, transparent 68%)`,
          pointerEvents: 'none',
        }}
      />
      <div
        style={{
          position: 'absolute',
          right: -180,
          bottom: 180,
          width: 620,
          height: 620,
          borderRadius: 999,
          background: `radial-gradient(circle, ${orbRight}1E 0%, transparent 68%)`,
          pointerEvents: 'none',
        }}
      />

      <div
        style={{
          position: 'absolute',
          top: 72,
          left: 36,
          right: 36,
          height: 76,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 16,
          zIndex: 4,
        }}
      >
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 12,
            background: '#FFFFFF',
            borderRadius: 999,
            padding: '10px 22px',
            border: `2px solid ${primary}28`,
            boxShadow: '0 10px 26px rgba(15,23,42,0.10)',
            transform: `scale(${Math.max(0.85, Math.min(1.2, logoScale || 1))})`,
            transformOrigin: logoPosition === 'top-right' ? 'right center' : 'left center',
          }}
        >
          {brand.logo_data_url ? (
            <Img
              src={brand.logo_data_url}
              style={{ height: 38, maxWidth: 210, objectFit: 'contain', display: 'block' }}
            />
          ) : (
            <span style={{ fontSize: 22, fontWeight: 800, color: '#0F172A' }}>{cleanName}</span>
          )}
        </div>
        <div
          style={{
            background: grad,
            color: '#FFFFFF',
            padding: '11px 22px',
            borderRadius: 999,
            fontSize: 18,
            fontWeight: 800,
            letterSpacing: 0.7,
            textTransform: 'uppercase',
            boxShadow: `0 10px 26px ${primary}44`,
            whiteSpace: 'nowrap',
          }}
        >
          {truncateWords(workflowDemo.demo_badge || `ASÍ LO RESUELVE ${cleanName.toUpperCase()}`, 28)}
        </div>
      </div>

      <div
        style={{
          position: 'absolute',
          top: 164,
          left: 40,
          right: 40,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 14,
        }}
      >
        <div style={{ fontSize: 30, fontWeight: 800, color: '#0F172A', letterSpacing: -0.6, lineHeight: 1.12 }}>
          {truncateWords(workflowDemo.demo_title || 'Vista real en vivo', 44)}
        </div>
        {activeItem && (
          <div
            style={{
              background: '#FFFFFF',
              border: `2.5px solid ${primary}`,
              color: primary,
              borderRadius: 999,
              padding: '6px 18px',
              fontSize: 18,
              fontWeight: 800,
              whiteSpace: 'nowrap',
              boxShadow: `0 8px 20px ${primary}28`,
            }}
          >
            ● {truncateWords(activeItem.hl.label, 20)}
          </div>
        )}
      </div>

      <div
        style={{
          position: 'absolute',
          left: 28,
          top: 222,
          width: vpW,
          height: vpH,
          borderRadius: 30,
          background: '#0F172A',
          padding: 10,
          boxShadow: '0 28px 68px rgba(15,23,42,0.24)',
        }}
      >
        <div
          style={{
            position: 'relative',
            width: '100%',
            height: '100%',
            borderRadius: 22,
            overflow: 'hidden',
            background: '#F4F6FA',
          }}
        >
          <div
            style={{
              position: 'absolute',
              left: 0,
              top: 0,
              width: planeW,
              height: planeH,
              transform: `translate(${cam.tx}px, ${cam.ty}px) scale(${cam.scale})`,
              transformOrigin: '0 0',
              willChange: 'transform',
            }}
          >
            <Img
              src={realScreenUrl}
              style={{
                width: '100%',
                height: '100%',
                display: 'block',
                objectFit: 'fill',
              }}
            />

            {activeBox && dimOp > 0.01 && (
              <svg
                width={planeW}
                height={planeH}
                viewBox={`0 0 ${planeW} ${planeH}`}
                style={{ position: 'absolute', inset: 0, pointerEvents: 'none' }}
              >
                <defs>
                  <mask id={`spot-mask-${activeIdx}`}>
                    <rect x={0} y={0} width={planeW} height={planeH} fill="white" />
                    <rect
                      x={Math.max(0, activeBox.x - 2)}
                      y={Math.max(0, activeBox.y - 2)}
                      width={activeBox.w + 4}
                      height={activeBox.h + 4}
                      rx={Math.max(4, 14 / cam.scale)}
                      ry={Math.max(4, 14 / cam.scale)}
                      fill="black"
                    />
                  </mask>
                </defs>
                <rect
                  x={0}
                  y={0}
                  width={planeW}
                  height={planeH}
                  fill={`rgba(15, 23, 42, ${dimOp.toFixed(3)})`}
                  mask={`url(#spot-mask-${activeIdx})`}
                />
              </svg>
            )}

            {activeItem && activeBox && (
              <div
                style={{
                  position: 'absolute',
                  left: activeBox.x,
                  top: activeBox.y,
                  width: activeBox.w,
                  height: activeBox.h,
                  pointerEvents: 'none',
                }}
              >
                <AnimatedBrandFocusBorder
                  width={activeBox.w}
                  height={activeBox.h}
                  color={primary}
                  localFrame={activeLocalF}
                  fps={fps}
                  cameraScale={cam.scale}
                  borderStyle={activeItem.hl.border_style || 'trace_glow'}
                />
              </div>
            )}
          </div>
        </div>
      </div>

      {items.length > 0 && (
        <div
          style={{
            position: 'absolute',
            left: 36,
            right: 36,
            top: 1290,
            display: 'flex',
            gap: 12,
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          {items.slice(0, 4).map((it, i) => {
            const isActive = i === activeIdx;
            const isPast = activeIdx > i;
            return (
              <div
                key={it.hl.id || i}
                style={{
                  flex: 1,
                  borderRadius: 18,
                  padding: '14px 16px',
                  background: isActive ? primary : '#FFFFFF',
                  color: isActive ? '#FFFFFF' : isPast ? '#0F172A' : '#475569',
                  border: isActive ? `2.5px solid ${primary}` : isPast ? `2px solid ${primary}66` : '2px solid #E2E8F0',
                  boxShadow: isActive ? `0 12px 28px ${primary}48` : '0 6px 16px rgba(15,23,42,0.06)',
                  fontSize: items.length >= 4 ? 19 : 22,
                  fontWeight: 800,
                  textAlign: 'center',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: 8,
                  transform: `scale(${isActive ? 1.03 : 1})`,
                }}
              >
                <span
                  style={{
                    width: 28,
                    height: 28,
                    borderRadius: 999,
                    background: isActive ? 'rgba(255,255,255,0.22)' : isPast ? `${primary}1A` : '#F1F5F9',
                    color: isActive ? '#FFFFFF' : primary,
                    fontSize: 15,
                    fontWeight: 900,
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    flexShrink: 0,
                  }}
                >
                  {isPast ? '✓' : i + 1}
                </span>
                <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  {truncateWords(it.hl.label, 22)}
                </span>
              </div>
            );
          })}
        </div>
      )}
    </AbsoluteFill>
  );
};

/**
 * Universal Brief-Driven Product Solution Demo Stage (ZERO hardcoded/unapproved stats!):
 * Shows either the user's real product screenshot (real_screen_data_url) OR an animated 3-step
 * operational workflow directly illustrating how the brand solves the client's problem before the close.
 */
const ProductWorkflowDemoStage: React.FC<{
  brand: ReelBrandKitProps;
  workflowDemo?: ReelWorkflowDemoProps;
  bullets?: string[];
  localFrame: number;
  fps: number;
  durationFrames: number;
  top?: number;
  contextText?: string;
  frame?: number;
  timings?: ReelCompositionProps['timings'];
  sceneDirectives?: ReelSceneDirectiveProps[];
  focusHighlights?: SceneFocusHighlight[];
}> = ({
  brand,
  workflowDemo,
  bullets = [],
  localFrame,
  fps,
  durationFrames,
  top = 852,
  contextText = '',
  frame,
  timings,
  sceneDirectives,
  focusHighlights,
}) => {
  const enter = spring({ frame: localFrame, fps, config: { damping: 14, stiffness: 120 } });
  const exit = interpolate(localFrame, [Math.max(10, durationFrames - 10), durationFrames], [1, 0], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });
  const op = Math.min(enter, exit);
  const floatY = Math.sin(localFrame / 18) * 4;
  const primary = brand.primary_color || '#0176D3';
  const secondary = brand.secondary_color || '#071640';
  const { grad } = buildBrandGradient(primary, secondary, brand.accent_color, brand.name);
  const cleanName = (brand.name && brand.name.toLowerCase() !== 'general' ? brand.name : 'Arias CRM')
    .replace(/\biclesia\s+ai\b/i, 'Iclesia');

  const fallback = resolveFallbackWorkflowSteps(cleanName, `${brand.tagline || ''} ${contextText}`, bullets);
  const demoBadge = workflowDemo?.demo_badge || fallback.demoBadge;
  const demoTitle = workflowDemo?.demo_title || fallback.demoTitle;
  const steps =
    Array.isArray(workflowDemo?.steps) && workflowDemo!.steps.length >= 2
      ? workflowDemo!.steps.slice(0, 3)
      : fallback.steps;
  const approvedStat = workflowDemo?.approved_stat || null;
  const realScreenUrl = workflowDemo?.real_screen_data_url || null;

  const phaseLen = Math.max(18, Math.floor(durationFrames / Math.max(1, steps.length)));
  let activeStepIdx = Math.min(steps.length - 1, Math.floor(localFrame / phaseLen));
  let phaseLocal = localFrame - activeStepIdx * phaseLen;

  const enabledPanelHighlights = collectEnabledFocusHighlights(sceneDirectives, focusHighlights);
  const allPanelScenesOff =
    Array.isArray(sceneDirectives) &&
    sceneDirectives.length > 0 &&
    sceneDirectives.some((d) => d?.focus_highlight_mode === 'off') &&
    enabledPanelHighlights.length === 0;
  let activePanelBorderStyle: 'trace_glow' | 'pulse_frame' | 'corner_brackets' = 'trace_glow';

  if (!realScreenUrl && timings && typeof frame === 'number' && enabledPanelHighlights.length > 0) {
    const offS = timings.offset ?? 0.25;
    const wordsArr = timings.words || [];
    const sentsArr = timings.sentences || [];
    const resolvedStarts = enabledPanelHighlights.map((hl, idx) => {
      const sc0 = Math.max(0, (hl.scene_index || 1) - 1);
      const sentStart = sentsArr[sc0] ? Math.round((sentsArr[sc0].start + offS) * fps) : frame - localFrame;
      if (typeof hl.start_offset_ms === 'number' && hl.start_offset_ms >= 0) {
        return sentStart + Math.round((hl.start_offset_ms / 1000) * fps);
      }
      const matched = findMultiWordTriggerFrame(hl.trigger_word, wordsArr, sc0, offS, fps);
      return matched !== null ? matched : (frame - localFrame) + idx * phaseLen;
    });
    let chosen = -1;
    for (let i = 0; i < resolvedStarts.length; i++) {
      if (frame >= resolvedStarts[i]) chosen = i;
    }
    if (chosen >= 0) {
      const targetHl = enabledPanelHighlights[chosen];
      activeStepIdx =
        typeof targetHl.panel_step_index === 'number'
          ? Math.max(0, Math.min(steps.length - 1, targetHl.panel_step_index))
          : Math.min(steps.length - 1, chosen);
      phaseLocal = Math.max(0, frame - resolvedStarts[chosen]);
      activePanelBorderStyle = targetHl.border_style || 'trace_glow';
    }
  }
  const stepPop = spring({ frame: Math.max(0, phaseLocal), fps, config: { damping: 13, stiffness: 165 } });

  return (
    <div
      style={{
        position: 'absolute',
        left: 56,
        right: 56,
        top,
        opacity: op,
        transform: `translateY(${(1 - enter) * 60 + floatY}px) scale(${0.94 + 0.06 * enter})`,
        borderRadius: 34,
        background: '#0F172A',
        padding: 14,
        boxShadow: '0 32px 72px rgba(7, 22, 64, 0.42)',
        fontFamily: FONT,
      }}
    >
      <div
        style={{
          borderRadius: 24,
          background: '#FFFFFF',
          overflow: 'hidden',
          display: 'flex',
          flexDirection: 'column',
          minHeight: 590,
        }}
      >
        {/* Top App Window Bar with Official Logo + Demo Title */}
        <div
          style={{
            background: '#F8FAFC',
            borderBottom: '2px solid #E2E8F0',
            padding: '18px 26px',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 16,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 16, minWidth: 0 }}>
            <div style={{ display: 'flex', gap: 7, flexShrink: 0 }}>
              <span style={{ width: 12, height: 12, borderRadius: 6, background: '#CBD5E1', display: 'inline-block' }} />
              <span style={{ width: 12, height: 12, borderRadius: 6, background: '#CBD5E1', display: 'inline-block' }} />
              <span style={{ width: 12, height: 12, borderRadius: 6, background: primary, display: 'inline-block' }} />
            </div>
            {brand.logo_data_url ? (
              <Img
                src={brand.logo_data_url}
                style={{ height: 34, maxWidth: 165, objectFit: 'contain', display: 'block', flexShrink: 0 }}
              />
            ) : (
              <span style={{ fontSize: 20, fontWeight: 800, color: secondary, whiteSpace: 'nowrap' }}>{cleanName}</span>
            )}
          </div>
          <div
            style={{
              background: grad,
              color: '#FFFFFF',
              padding: '7px 18px',
              borderRadius: 999,
              fontSize: 15,
              fontWeight: 800,
              letterSpacing: 0.6,
              textTransform: 'uppercase',
              whiteSpace: 'nowrap',
            }}
          >
            {truncateWords(demoBadge, 32)}
          </div>
        </div>

        {/* Title Row + Optional Backed Stat ONLY if approved by Brand Kit / Brief */}
        <div
          style={{
            padding: '20px 28px 14px',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 16,
          }}
        >
          <div style={{ fontSize: 30, fontWeight: 800, color: '#071640', lineHeight: 1.14, letterSpacing: -0.6 }}>
            {truncateWords(demoTitle, 46)}
          </div>
          {approvedStat && (
            <div
              style={{
                background: `${primary}14`,
                border: `2px solid ${primary}44`,
                borderRadius: 16,
                padding: '8px 16px',
                textAlign: 'right',
                flexShrink: 0,
              }}
            >
              <div style={{ fontSize: 13, fontWeight: 700, color: '#475569' }}>{approvedStat.label}</div>
              <div style={{ fontSize: 24, fontWeight: 800, color: primary, lineHeight: 1.1 }}>{approvedStat.value}</div>
            </div>
          )}
        </div>

        {/* Body: Real Uploaded Product Screenshot OR Animated 3-Step Brief-Driven Operational Workflow */}
        {workflowDemo?.lot_map_semantic && !realScreenUrl && (
          <div style={{ padding: '4px 26px 8px' }}>
            <LotMapSemanticStrip items={workflowDemo.lot_map_items} />
          </div>
        )}
        {realScreenUrl ? (
          <div style={{ padding: '6px 26px 24px', flex: 1, display: 'flex', flexDirection: 'column', gap: 14 }}>
            <div
              style={{
                flex: 1,
                minHeight: 340,
                maxHeight: 380,
                borderRadius: 18,
                overflow: 'hidden',
                border: `2px solid ${primary}33`,
                background: '#F1F5F9',
                boxShadow: '0 10px 28px rgba(15,23,42,0.10)',
              }}
            >
              <Img
                src={realScreenUrl}
                style={{
                  width: '100%',
                  height: '100%',
                  objectFit: 'cover',
                  objectPosition: '50% 20%',
                  transform: `scale(${1 + 0.04 * stepPop})`,
                }}
              />
            </div>
            <div style={{ display: 'flex', gap: 10 }}>
              {steps.map((st, idx) => {
                const isActive = idx === activeStepIdx;
                return (
                  <div
                    key={idx}
                    style={{
                      flex: 1,
                      borderRadius: 14,
                      padding: '10px 14px',
                      background: isActive ? grad : '#F8FAFC',
                      color: isActive ? '#FFFFFF' : '#334155',
                      border: isActive ? 'none' : '1.5px solid #E2E8F0',
                      fontSize: 17,
                      fontWeight: 800,
                      textAlign: 'center',
                    }}
                  >
                    {truncateWords(st.label, 24)}
                  </div>
                );
              })}
            </div>
          </div>
        ) : (
          <div style={{ padding: '8px 26px 26px', flex: 1, display: 'flex', flexDirection: 'column', gap: 16 }}>
            {steps.map((st, idx) => {
              const isActive = idx === activeStepIdx;
              const isDone = idx < activeStepIdx;
              const rowEnter = spring({
                frame: Math.max(0, localFrame - idx * 5),
                fps,
                config: { damping: 14, stiffness: 150 },
              });
              return (
                <div
                  key={idx}
                  style={{
                    position: 'relative',
                    flex: 1,
                    borderRadius: 22,
                    padding: '20px 24px',
                    background: isActive ? '#F8FBFF' : '#F8FAFC',
                    border: isActive && allPanelScenesOff ? `3px solid ${primary}` : isActive ? '2px solid transparent' : '1.5px solid #E2E8F0',
                    boxShadow: isActive ? `0 14px 34px ${primary}2E` : 'none',
                    transform: `translateY(${(1 - rowEnter) * 18}px) scale(${isActive ? 1 + 0.018 * stepPop : 1})`,
                    opacity: rowEnter,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 18,
                  }}
                >
                  {isActive && !allPanelScenesOff && (
                    <AnimatedBrandFocusBorder
                      width={888}
                      height={118}
                      color={primary}
                      localFrame={phaseLocal}
                      fps={fps}
                      cameraScale={1}
                      borderStyle={activePanelBorderStyle}
                      radiusPx={22}
                    />
                  )}
                  <div style={{ display: 'flex', alignItems: 'center', gap: 18, minWidth: 0, flex: 1 }}>
                    <div
                      style={{
                        width: 52,
                        height: 52,
                        borderRadius: 16,
                        background: isActive || isDone ? grad : '#E2E8F0',
                        color: isActive || isDone ? '#FFFFFF' : '#475569',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        fontSize: 24,
                        fontWeight: 800,
                        flexShrink: 0,
                        boxShadow: isActive ? `0 8px 20px ${primary}48` : 'none',
                      }}
                    >
                      {isDone ? '✓' : idx + 1}
                    </div>
                    <div style={{ minWidth: 0 }}>
                      <div
                        style={{
                          fontSize: 25,
                          fontWeight: 800,
                          color: '#071640',
                          lineHeight: 1.15,
                          letterSpacing: -0.4,
                        }}
                      >
                        {st.label}
                      </div>
                      {st.detail && (
                        <div
                          style={{
                            fontSize: 19,
                            fontWeight: 600,
                            color: '#475569',
                            marginTop: 5,
                            lineHeight: 1.22,
                          }}
                        >
                          {st.detail}
                        </div>
                      )}
                    </div>
                  </div>
                  <div
                    style={{
                      background: isActive || isDone ? '#DCFCE7' : '#EEF2F6',
                      color: isActive || isDone ? '#15803D' : '#475569',
                      border: isActive || isDone ? '1.5px solid #86EFAC' : '1.5px solid #CBD5E1',
                      borderRadius: 999,
                      padding: '9px 18px',
                      fontSize: 17,
                      fontWeight: 800,
                      whiteSpace: 'nowrap',
                      flexShrink: 0,
                    }}
                  >
                    {isActive || isDone ? `✓ ${st.status_badge}` : st.status_badge}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};

const BenefitSvgIcon: React.FC<{ idx: number }> = ({ idx }) => {
  if (idx === 0) {
    return (
      <svg width="30" height="30" viewBox="0 0 24 24" fill="none" stroke="#FFFFFF" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
        <path d="M3 17l6-6 4 4 8-8" />
        <path d="M17 7h4v4" />
      </svg>
    );
  }
  if (idx === 1) {
    return (
      <svg width="30" height="30" viewBox="0 0 24 24" fill="none" stroke="#FFFFFF" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
        <path d="M12 2l7 4v6c0 5-3.5 8.5-7 10-3.5-1.5-7-5-7-10V6l7-4z" />
        <path d="M9 12l2 2 4-4" />
      </svg>
    );
  }
  return (
    <svg width="30" height="30" viewBox="0 0 24 24" fill="none" stroke="#FFFFFF" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
      <path d="M13 2L4 14h7l-1 8 9-12h-7l1-8z" />
    </svg>
  );
};

const AnimatedBenefitPills: React.FC<{
  bullets: string[];
  primary: string;
  localFrame: number;
  fps: number;
  durationFrames: number;
  top?: number;
}> = ({ bullets, primary, localFrame, fps, durationFrames, top = 885 }) => {
  const exit = interpolate(localFrame, [Math.max(10, durationFrames - 10), durationFrames], [1, 0], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });
  const brightPrimary = liftAccentForDarkVideo(primary);
  return (
    <div
      style={{
        position: 'absolute',
        left: 64,
        right: 64,
        top,
        display: 'flex',
        flexDirection: 'column',
        gap: 16,
        opacity: exit,
        zIndex: 20,
      }}
    >
      {bullets.slice(0, 3).map((b, idx) => {
        const s = spring({
          frame: Math.max(0, localFrame - idx * 7),
          fps,
          config: { damping: 14, stiffness: 135 },
        });
        return (
          <div
            key={idx}
            style={{
              background: 'linear-gradient(135deg, rgba(255,255,255,0.98) 0%, rgba(248,250,252,0.95) 100%)',
              borderRadius: 24,
              padding: '20px 28px',
              display: 'flex',
              alignItems: 'center',
              gap: 22,
              boxShadow: '0 20px 44px rgba(10, 14, 24, 0.24), inset 0 1.5px 0 rgba(255,255,255,1)',
              border: '2px solid rgba(255,255,255,0.92)',
              borderLeft: `9px solid ${primary}`,
              opacity: s,
              transform: `translateX(${(1 - s) * -76}px) scale(${0.95 + 0.05 * s})`,
            }}
          >
            <div
              style={{
                width: 56,
                height: 56,
                borderRadius: 16,
                background: `linear-gradient(145deg, ${brightPrimary} 0%, ${primary} 100%)`,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                boxShadow: `0 10px 24px ${primary}66`,
                flexShrink: 0,
              }}
            >
              <BenefitSvgIcon idx={idx} />
            </div>
            <div style={{ flex: 1 }}>
              <div style={{ fontFamily: FONT, fontSize: 17, fontWeight: 800, color: primary, textTransform: 'uppercase', letterSpacing: 1.1 }}>
                VENTAJA #{idx + 1}
              </div>
              <div
                style={{
                  fontFamily: FONT,
                  fontSize: 32,
                  fontWeight: 800,
                  color: '#0F172A',
                  lineHeight: 1.15,
                  marginTop: 2,
                }}
              >
                {b}
              </div>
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
  accent?: string;
  brandName?: string;
  keywords?: string[];
  bottom?: number;
}> = ({ words, currentTimeS, primary, secondary, accent, brandName, keywords = [], bottom = 195 }) => {
  if (!words.length) return null;

  const { grad } = buildBrandGradient(primary, secondary, accent, brandName);

  // Find active word index and show a crisp 4-to-5-word Claude floating luminous white pill
  let activeIdx = words.findIndex((w) => currentTimeS >= w.start - 0.06 && currentTimeS <= w.end + 0.14);
  if (activeIdx < 0) {
    activeIdx = words.findIndex((w) => w.start > currentTimeS) - 1;
    if (activeIdx < 0) activeIdx = words.length - 1;
  }

  const chunkSize = 5;
  const chunkStart = Math.floor(Math.max(0, activeIdx) / chunkSize) * chunkSize;
  const visible = words.slice(chunkStart, chunkStart + chunkSize);

  return (
    <div
      style={{
        position: 'absolute',
        left: 56,
        right: 56,
        bottom,
        display: 'flex',
        justifyContent: 'center',
        zIndex: 36,
        pointerEvents: 'none',
      }}
    >
      <div
        style={{
          position: 'relative',
          overflow: 'hidden',
          background: 'rgba(255, 255, 255, 0.94)',
          borderRadius: 34,
          padding: '24px 38px 26px',
          boxShadow: '0 20px 50px rgba(7, 22, 64, 0.26), inset 0 2px 0 rgba(255,255,255,1)',
          border: '2px solid rgba(255, 255, 255, 0.96)',
          display: 'flex',
          flexWrap: 'wrap',
          justifyContent: 'center',
          alignItems: 'center',
          gap: '10px 22px',
          maxWidth: 940,
        }}
      >
        <div
          style={{
            position: 'absolute',
            top: 0,
            left: 0,
            right: 0,
            height: 6,
            background: grad,
          }}
        />
        {visible.map((w, idx) => {
          const absIdx = chunkStart + idx;
          const spoken = absIdx <= activeIdx;
          const isCurrent = absIdx === activeIdx;
          const isKw = keywords.some((k) => norm(k) === norm(w.text));
          const highlight = isCurrent || (spoken && isKw);
          const wordStyle: React.CSSProperties = {
            fontFamily: FONT,
            fontSize: 52,
            fontWeight: 800,
            lineHeight: 1.14,
            letterSpacing: -0.6,
            padding: isCurrent ? '0 5px' : '0 1px',
            opacity: spoken ? 1 : 0.34,
            transform: isCurrent ? 'scale(1.08)' : highlight ? 'scale(1.03)' : 'scale(1)',
            display: 'inline-block',
          };
          return highlight ? (
            <GradText key={`${w.start}-${idx}`} gradient={grad} style={wordStyle}>
              {w.text}
            </GradText>
          ) : (
            <span key={`${w.start}-${idx}`} style={{ ...wordStyle, color: '#071640' }}>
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
  subheadline,
  bullets,
  cta,
  keywords,
  photoDataUrls,
  videoClipUrls,
  sceneMedia,
  workflowDemo,
  creativeFinish = 'sobrio',
  sceneDirectives,
  motionCues,
  focusHighlights,
  logoPosition,
  logoScale,
  timings,
}) => {
  const frame = useCurrentFrame();
  const { fps, durationInFrames } = useVideoConfig();
  const primary = brand.primary_color || '#A71929';
  const secondary = brand.secondary_color || '#24070B';
  const off = timings.offset ?? 0.25;
  const narrTimeS = frame / fps - off;

  const sents = timings.sentences || [];
  const videos = Array.isArray(videoClipUrls) ? videoClipUrls.filter(Boolean) : [];
  const photos = photoDataUrls.length > 0 ? photoDataUrls : [''];
  const explicitMedia = Array.isArray(sceneMedia) ? sceneMedia : [];

  const outroStartFrame = Math.min(
    durationInFrames - Math.round(fps * 3.0),
    Math.max(Math.round(fps * 4), Math.round((timings.end_from_s || timings.total_duration - 4) * fps)),
  );
  const hookEndFrameGlass =
    sents.length > 1 ? Math.max(Math.round(fps * 2.5), Math.round((sents[1].start + off) * fps)) : Math.round(fps * 3.5);
  const hasRealScreenGlass = Boolean(workflowDemo?.real_screen_data_url);
  const realScreenWinGlass = hasRealScreenGlass
    ? resolveRealScreenWindowAndTimeline({
        timings,
        fps,
        hookEndFrame: hookEndFrameGlass,
        outroStartFrame,
        sceneDirectives,
        focusHighlights,
      })
    : null;
  const isRealScreenActiveGlass = Boolean(
    realScreenWinGlass && frame >= realScreenWinGlass.stageStartFrame - 4 && frame <= realScreenWinGlass.stageEndFrame + 4,
  );
  const activeSentGlass = sents.find(
    (s, idx) => idx > 0 && idx < sents.length - 1 && narrTimeS >= s.start - 0.1 && narrTimeS <= s.end + 0.25,
  );
  const activeSentWordsGlass = activeSentGlass ? (timings.words || []).filter((w) => w.s === activeSentGlass.index) : [];
  const punch = computeKeywordPunch(frame, fps, off, timings.words, keywords, 1.0);

  const sceneSegments = sents.length > 0
    ? sents.map((s, idx) => {
        const isFinalScene = sents.length > 1 && idx === sents.length - 1;
        const assigned = explicitMedia[idx];
        const pickedVideo = assigned
          ? assigned.kind === 'video' ? assigned.src : null
          : videos.length === 0
            ? null
            : isFinalScene && videos.length >= 4
              ? videos[videos.length - 1]
              : videos[idx % videos.length];
        const pickedPhoto = assigned && assigned.kind === 'photo' ? assigned.src : photos[idx % photos.length];
        return {
          idx,
          text: s.text,
          from: idx === 0 ? 0 : Math.max(0, Math.round((s.start + off) * fps) - 5),
          to: idx + 1 < sents.length ? Math.round((sents[idx + 1].start + off) * fps) + 5 : durationInFrames,
          video: pickedVideo,
          photo: pickedPhoto,
          zoomIn: idx % 2 === 0,
        };
      })
    : [{
        idx: 0,
        text: headline,
        from: 0,
        to: durationInFrames,
        video: explicitMedia[0] ? (explicitMedia[0].kind === 'video' ? explicitMedia[0].src : null) : videos[0] || null,
        photo: explicitMedia[0]?.kind === 'photo' ? explicitMedia[0].src : photos[0],
        zoomIn: true,
      }];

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
        {/* Clear daylight footage — minimal whisper edge gradient ONLY behind bottom typography! */}
        <AbsoluteFill
          style={{
            background: `linear-gradient(180deg, rgba(10,14,24,0.16) 0%, rgba(10,14,24,0) 16%, rgba(10,14,24,0) 68%, rgba(10,14,24,0.38) 100%)`,
          }}
        />
      </AbsoluteFill>

      <OpeningLightWipe primary={primary} secondary={secondary} frame={frame} />
      <TopProgressBar primary={primary} frame={frame} durationInFrames={durationInFrames} />

      {/* 2. Configurable Floating Official Brand Pill (proportional in opening, discrete during scenes!) */}
      <BrandPill
        brand={brand}
        opacity={clamp01(interpolate(frame, [outroStartFrame - 8, outroStartFrame], [1, 0], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' }))}
        logoPosition={logoPosition}
        logoScale={logoScale}
        defaultPosition="top-left"
        mode="pill"
        subtle={activeSegIdx > 0}
      />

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

      {/* 4. Middle Scenes — Face-Safe Lower-Half Frosted Agency Card (keeps upper 54% 100% clear over human faces!) */}
      {isMiddleCard && frame < outroStartFrame && (
        <div
          style={{
            position: 'absolute',
            left: 56,
            right: 56,
            bottom: 220,
            display: 'flex',
            alignItems: 'flex-end',
            justifyContent: 'center',
          }}
        >
          <div
            style={{
              width: '100%',
              minHeight: 420,
              borderRadius: 44,
              background: 'linear-gradient(160deg, rgba(255, 255, 255, 0.90) 0%, rgba(244, 246, 250, 0.86) 100%)',
              border: '2.5px solid rgba(255, 255, 255, 0.94)',
              borderTop: `8px solid ${primary}`,
              boxShadow: '0 28px 72px rgba(10, 14, 24, 0.30), inset 0 2px 0 rgba(255, 255, 255, 0.96)',
              padding: '48px 50px',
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
                fontSize: activeSeg.text.length > 56 ? 52 : activeSeg.text.length > 40 ? 60 : 68,
                fontWeight: 800,
                lineHeight: 1.08,
                letterSpacing: -1.8,
                color: '#1A1D24',
              }}
            >
              {renderTwoToneWords(activeSeg.text, '#1A1D24', primary, 2)}
            </div>
          </div>
        </div>
      )}

      {/* 4b. Single-Copy Real Screenshot Sequential Spotlight (when user uploaded a real capture!) */}
      {isRealScreenActiveGlass && workflowDemo && realScreenWinGlass && (
        <RealScreenSpotlightStage
          brand={brand}
          workflowDemo={workflowDemo}
          frame={frame}
          fps={fps}
          stageStartFrame={realScreenWinGlass.stageStartFrame}
          stageEndFrame={realScreenWinGlass.stageEndFrame}
          items={realScreenWinGlass.items}
          logoPosition={logoPosition}
          logoScale={logoScale}
        />
      )}
      {isRealScreenActiveGlass && frame < outroStartFrame && activeSentWordsGlass.length > 0 && (
        <KaraokeCaption
          words={activeSentWordsGlass}
          currentTimeS={narrTimeS}
          primary={primary}
          secondary={secondary}
          accent={brand.accent_color}
          brandName={brand.name}
          keywords={keywords}
          bottom={108}
        />
      )}

      {/* 4c. Word-Synchronized Motion Cues (Calendar on "cierre", Ventas -> Administración cards, etc.) */}
      {!isRealScreenActiveGlass && (
        <TimedSceneCueLayer
          brand={brand}
          cues={motionCues || []}
          sceneDirectives={sceneDirectives}
          timings={timings}
          frame={frame}
          fps={fps}
          outroStartFrame={outroStartFrame}
          creativeFinish={creativeFinish}
        />
      )}

      {/* 5. Universal Claude Luminous White Closing Finale (STANDARD ON 100% OF REELS!) */}
      {frame >= outroStartFrame - 4 && (
        <LuminousBrandEndCard
          brand={brand}
          headline={headline}
          subheadline={subheadline}
          bullets={bullets}
          cta={cta}
          localFrame={Math.max(0, frame - outroStartFrame)}
          totalOutroFrames={Math.max(30, durationInFrames - outroStartFrame)}
          fps={fps}
          logoScale={logoScale}
          creativeFinish={creativeFinish}
        />
      )}
    </AbsoluteFill>
  );
};

const CinemaKpiReel916: React.FC<ReelCompositionProps> = ({
  brand,
  kicker,
  headline,
  subheadline,
  bullets,
  cta,
  keywords,
  photoDataUrls,
  videoClipUrls,
  sceneMedia,
  workflowDemo,
  sceneDirectives,
  focusHighlights,
  logoPosition,
  logoScale,
  timings,
}) => {
  const frame = useCurrentFrame();
  const { fps, durationInFrames } = useVideoConfig();
  const primary = brand.primary_color || '#A71929';
  const secondary = brand.secondary_color || '#24070B';
  const darkBgAccent = liftAccentForDarkVideo(primary);
  const off = timings.offset ?? 0.25;
  const narrTimeSCinema = frame / fps - off;
  const sents = timings.sentences || [];
  const videos = Array.isArray(videoClipUrls) ? videoClipUrls.filter(Boolean) : [];
  const photos = photoDataUrls.length > 0 ? photoDataUrls : [''];
  const explicitMedia = Array.isArray(sceneMedia) ? sceneMedia : [];

  const outroStartFrame = Math.min(
    durationInFrames - Math.round(fps * 3.0),
    Math.max(Math.round(fps * 4), Math.round((timings.end_from_s || timings.total_duration - 4) * fps)),
  );
  const hookEndCinema =
    sents.length > 1 ? Math.max(Math.round(fps * 2.5), Math.round((sents[1].start + off) * fps)) : Math.round(fps * 3.5);
  const hasRealScreenCinema = Boolean(workflowDemo?.real_screen_data_url);
  const realScreenWinCinema = hasRealScreenCinema
    ? resolveRealScreenWindowAndTimeline({
        timings,
        fps,
        hookEndFrame: hookEndCinema,
        outroStartFrame,
        sceneDirectives,
        focusHighlights,
      })
    : null;
  const isRealScreenActiveCinema = Boolean(
    realScreenWinCinema && frame >= realScreenWinCinema.stageStartFrame - 4 && frame <= realScreenWinCinema.stageEndFrame + 4,
  );
  const activeSentCinema = sents.find(
    (s, idx) => idx > 0 && idx < sents.length - 1 && narrTimeSCinema >= s.start - 0.1 && narrTimeSCinema <= s.end + 0.25,
  );
  const activeSentWordsCinema = activeSentCinema ? (timings.words || []).filter((w) => w.s === activeSentCinema.index) : [];
  const punch = computeKeywordPunch(frame, fps, off, timings.words, keywords, 1.05);

  const sceneSegments = sents.length > 0
    ? sents.map((s, idx) => {
        const isFinalScene = sents.length > 1 && idx === sents.length - 1;
        const assigned = explicitMedia[idx];
        const pickedVideo = assigned
          ? assigned.kind === 'video' ? assigned.src : null
          : videos.length === 0 ? null : isFinalScene && videos.length >= 4 ? videos[videos.length - 1] : videos[idx % videos.length];
        const pickedPhoto = assigned && assigned.kind === 'photo' ? assigned.src : photos[idx % photos.length];
        return {
          idx,
          text: s.text,
          from: idx === 0 ? 0 : Math.max(0, Math.round((s.start + off) * fps) - 5),
          to: idx + 1 < sents.length ? Math.round((sents[idx + 1].start + off) * fps) + 5 : durationInFrames,
          video: pickedVideo,
          photo: pickedPhoto,
          zoomIn: idx % 2 === 0,
        };
      })
    : [{
        idx: 0,
        text: headline,
        from: 0,
        to: durationInFrames,
        video: explicitMedia[0] ? (explicitMedia[0].kind === 'video' ? explicitMedia[0].src : null) : videos[0] || null,
        photo: explicitMedia[0]?.kind === 'photo' ? explicitMedia[0].src : photos[0],
        zoomIn: true,
      }];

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
            background: `linear-gradient(180deg, rgba(10,14,24,0.30) 0%, rgba(10,14,24,0) 16%, rgba(10,14,24,0) 64%, rgba(10,14,24,0.64) 100%)`,
          }}
        />
      </AbsoluteFill>

      <OpeningLightWipe primary={primary} secondary={secondary} frame={frame} />
      <TopProgressBar primary={primary} frame={frame} durationInFrames={durationInFrames} />
      <BrandRibbonSvg primary={primary} secondary={secondary} drift={Math.sin(frame / 36)} />

      {/* Configurable Brand Pill (proportional in opening, discrete during scenes!) */}
      <BrandPill
        brand={brand}
        opacity={clamp01(interpolate(frame, [outroStartFrame - 8, outroStartFrame], [1, 0], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' }))}
        logoPosition={logoPosition}
        logoScale={logoScale}
        defaultPosition="top-left"
        mode="pill"
        subtle={activeSegIdx > 0}
      />

      {/* Face-Safe Lower-Deck Focus Spotlight Badge in Middle Scenes (NEVER covers upper-half faces!) */}
      {isMid && frame < outroStartFrame && (
        <div
          style={{
            position: 'absolute',
            left: 64,
            right: 64,
            bottom: 650,
            opacity: clamp01(enter),
            transform: `translateY(${(1 - enter) * 32}px) scale(${0.94 + 0.06 * enter})`,
            background: 'rgba(255,255,255,0.96)',
            borderRadius: 24,
            padding: '20px 28px',
            borderLeft: `10px solid ${primary}`,
            boxShadow: `0 22px 52px rgba(10,14,24,0.38), 0 0 24px ${primary}55`,
          }}
        >
          <div style={{ fontSize: 19, fontWeight: 800, color: primary, textTransform: 'uppercase', letterSpacing: 1 }}>
            ● ENFOQUE CLAVE #{activeSegIdx}
          </div>
          <div style={{ fontSize: 34, fontWeight: 800, color: '#0F172A', lineHeight: 1.15, marginTop: 4 }}>
            {activeBullet}
          </div>
        </div>
      )}

      {/* Lower-Third Bold Kinetic Typography until Luminous Closing Finale */}
      {frame < outroStartFrame && (
        <div
          style={{
            position: 'absolute',
            left: 64,
            right: 84,
            bottom: 300,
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
      )}

      {isRealScreenActiveCinema && workflowDemo && realScreenWinCinema && (
        <RealScreenSpotlightStage
          brand={brand}
          workflowDemo={workflowDemo}
          frame={frame}
          fps={fps}
          stageStartFrame={realScreenWinCinema.stageStartFrame}
          stageEndFrame={realScreenWinCinema.stageEndFrame}
          items={realScreenWinCinema.items}
          logoPosition={logoPosition}
          logoScale={logoScale}
        />
      )}
      {isRealScreenActiveCinema && frame < outroStartFrame && activeSentWordsCinema.length > 0 && (
        <KaraokeCaption
          words={activeSentWordsCinema}
          currentTimeS={narrTimeSCinema}
          primary={primary}
          secondary={secondary}
          accent={brand.accent_color}
          brandName={brand.name}
          keywords={keywords}
          bottom={108}
        />
      )}

      {/* Universal Claude Luminous White Closing Finale (STANDARD ON 100% OF REELS!) */}
      {frame >= outroStartFrame - 4 && (
        <LuminousBrandEndCard
          brand={brand}
          headline={headline}
          subheadline={subheadline}
          bullets={bullets}
          cta={cta}
          localFrame={Math.max(0, frame - outroStartFrame)}
          totalOutroFrames={Math.max(30, durationInFrames - outroStartFrame)}
          fps={fps}
          logoScale={logoScale}
        />
      )}
    </AbsoluteFill>
  );
};

/**
 * NEW 4TH STYLE: EditorialCleanReel916 ("Editorial Limpio · Estilo Iclesia")
 * Faithful port of Claude's golden Iclesia R05 template (src_ic_Reel.tsx):
 * Full-bleed bright sunlit moving-people video -> elastic keyword camera punch zoom ->
 * floating white BrandPill -> crisp white lower HookPill -> floating white KaraokeCaption pill ->
 * floating gradient Feature Badge -> Universal LuminousBrandEndCard!
 */
const EditorialCleanReel916: React.FC<ReelCompositionProps> = ({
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
  sceneMedia,
  workflowDemo,
  creativeFinish = 'limpio',
  sceneDirectives,
  motionCues,
  focusHighlights,
  logoPosition,
  logoScale,
  timings,
}) => {
  const frame = useCurrentFrame();
  const { fps, durationInFrames } = useVideoConfig();
  const primary = brand.primary_color || '#2563EB';
  const secondary = brand.secondary_color || '#071640';
  const { grad, orbLeft, orbRight } = buildBrandGradient(primary, secondary, brand.accent_color, brand.name);
  const off = timings.offset ?? 0.25;
  const narrTimeS = frame / fps - off;

  const sents = timings.sentences || [];
  const outroStartFrame = Math.min(
    durationInFrames - Math.round(fps * 3.0),
    Math.max(Math.round(fps * 4), Math.round((timings.end_from_s || timings.total_duration - 4) * fps)),
  );
  const hookEndFrame =
    sents.length > 1
      ? Math.max(Math.round(fps * 2.5), Math.round((sents[1].start + off) * fps))
      : Math.round(fps * 4.0);

  const punch = computeKeywordPunch(frame, fps, off, timings.words, keywords, 1.2);
  const videos = Array.isArray(videoClipUrls) ? videoClipUrls.filter(Boolean) : [];
  const photos = photoDataUrls.length > 0 ? photoDataUrls : [''];
  const explicitMedia = Array.isArray(sceneMedia) ? sceneMedia : [];
  const sceneSegments = sents.length > 0
    ? sents.map((s, idx) => {
        const assigned = explicitMedia[idx];
        return {
          from: idx === 0 ? 0 : Math.max(0, Math.round((s.start + off) * fps) - 5),
          to: idx + 1 < sents.length ? Math.round((sents[idx + 1].start + off) * fps) + 5 : outroStartFrame + 10,
          video: assigned ? (assigned.kind === 'video' ? assigned.src : null) : videos.length > 0 ? videos[idx % videos.length] : null,
          photo: assigned && assigned.kind === 'photo' ? assigned.src : photos[idx % photos.length],
          zoomIn: idx % 2 === 0,
        };
      })
    : [{
        from: 0,
        to: outroStartFrame + 10,
        video: explicitMedia[0] ? (explicitMedia[0].kind === 'video' ? explicitMedia[0].src : null) : videos[0] || null,
        photo: explicitMedia[0]?.kind === 'photo' ? explicitMedia[0].src : photos[0],
        zoomIn: true,
      }];

  const pillOp = Math.min(
    interpolate(frame, [2, 16], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' }),
    interpolate(frame, [outroStartFrame - 8, outroStartFrame], [1, 0], {
      extrapolateLeft: 'clamp',
      extrapolateRight: 'clamp',
    }),
  );

  const activeSent = sents.find(
    (s, idx) => idx > 0 && idx < sents.length - 1 && narrTimeS >= s.start - 0.1 && narrTimeS <= s.end + 0.25,
  );
  const activeSentWords = activeSent ? (timings.words || []).filter((w) => w.s === activeSent.index) : [];

  // Universal Solution Demo Stage BEFORE close (so viewer ALWAYS sees how the product solves the problem!)
  const hasRealScreenEd = Boolean(workflowDemo?.real_screen_data_url);
  const realScreenWinEd = hasRealScreenEd
    ? resolveRealScreenWindowAndTimeline({
        timings,
        fps,
        hookEndFrame,
        outroStartFrame,
        sceneDirectives,
        focusHighlights,
      })
    : null;
  const isRealScreenActiveEd = Boolean(
    realScreenWinEd && frame >= realScreenWinEd.stageStartFrame - 4 && frame <= realScreenWinEd.stageEndFrame + 4,
  );
  const middleSpan = Math.max(48, outroStartFrame - hookEndFrame);
  const avoidIllustratedEd = Boolean(workflowDemo?.avoid_illustrated_demo);
  const demoStart = hookEndFrame + Math.round(middleSpan * 0.20);
  const demoEnd = outroStartFrame - 6;
  const isDemoActive = !hasRealScreenEd && !avoidIllustratedEd && demoEnd > demoStart + 24 && frame >= demoStart && frame <= demoEnd + 4;
  const splitEnter = interpolate(frame, [demoStart - 8, demoStart + 6], [0, 1], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });
  const splitExit = interpolate(frame, [demoEnd - 6, demoEnd + 8], [1, 0], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });
  const splitProgress = !hasRealScreenEd && demoEnd > demoStart + 24 ? clamp01(Math.min(splitEnter, splitExit)) : 0;
  const videoWindowHeight = Math.round(1920 - splitProgress * 1095); // 1920px -> 825px face-safe upper hero!

  return (
    <AbsoluteFill style={{ backgroundColor: secondary, fontFamily: FONT, overflow: 'hidden' }}>
      {/* 1. Full-Bleed Bright Moving Footage (docks cleanly into upper 43% during Solution Demo Stage!) */}
      <div
        style={{
          position: 'absolute',
          top: 0,
          left: 0,
          right: 0,
          height: videoWindowHeight,
          overflow: 'hidden',
        }}
      >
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
          {/* Ultra-light clarity veil — preserves bright crisp footage with zero darkening across faces */}
          <AbsoluteFill
            style={{
              background:
                splitProgress > 0.25
                  ? 'linear-gradient(180deg, rgba(7,22,64,0.12) 0%, rgba(7,22,64,0) 20%, rgba(7,22,64,0) 82%, rgba(7,22,64,0.18) 100%)'
                  : 'linear-gradient(180deg, rgba(7,22,64,0.14) 0%, rgba(7,22,64,0) 18%, rgba(7,22,64,0) 64%, rgba(7,22,64,0.26) 100%)',
            }}
          />
        </AbsoluteFill>
      </div>

      {/* Face-Safe Luminous Lower Studio Deck for Product Solution Demo */}
      {splitProgress > 0.01 && (
        <div
          style={{
            position: 'absolute',
            left: 0,
            right: 0,
            top: videoWindowHeight - 10,
            bottom: 0,
            opacity: splitProgress,
            background: 'linear-gradient(180deg, #F7F8FC 0%, #EEF4FA 100%)',
            borderTop: '7px solid transparent',
            borderImage: `${grad} 1`,
            boxShadow: '0 -18px 48px rgba(7,22,64,0.20)',
            zIndex: 8,
            pointerEvents: 'none',
            overflow: 'hidden',
          }}
        >
          <div
            style={{
              position: 'absolute',
              left: -180,
              top: 40,
              width: 620,
              height: 620,
              borderRadius: 999,
              background: `radial-gradient(circle, ${orbLeft}28 0%, transparent 68%)`,
            }}
          />
          <div
            style={{
              position: 'absolute',
              right: -180,
              bottom: -120,
              width: 640,
              height: 640,
              borderRadius: 999,
              background: `radial-gradient(circle, ${orbRight}24 0%, transparent 68%)`,
            }}
          />
        </div>
      )}

      <OpeningLightWipe primary={primary} secondary={secondary} frame={frame} />
      <TopProgressBar primary={primary} frame={frame} durationInFrames={durationInFrames} />

      {/* 2. Proportional Official LogoPill (prominent on opening, discrete during middle scenes!) */}
      <BrandPill
        brand={brand}
        opacity={clamp01(pillOp)}
        translateY={(1 - clamp01(pillOp)) * -16}
        logoPosition={logoPosition}
        logoScale={logoScale}
        defaultPosition="top-left"
        mode="pill"
        subtle={frame >= hookEndFrame}
      />

      {/* 3. Opening Luminous White Situation Card (0-3s: unmistakable client pain / message — never blocks faces!) */}
      <LuminousHookPill
        brand={brand}
        kicker={workflowDemo?.opening_context_label || kicker}
        lines={[hookOverlay[0] || headline.slice(0, 26), hookOverlay[1] || '']}
        frame={frame}
        hookEndFrame={hookEndFrame}
        fps={fps}
        bottom={240}
      />

      {/* 4. Brief-Driven Product Solution Demo Stage (Single-Copy Real Screen Spotlight OR Illustrated 3-Step Panel!) */}
      {isRealScreenActiveEd && workflowDemo && realScreenWinEd ? (
        <RealScreenSpotlightStage
          brand={brand}
          workflowDemo={workflowDemo}
          frame={frame}
          fps={fps}
          stageStartFrame={realScreenWinEd.stageStartFrame}
          stageEndFrame={realScreenWinEd.stageEndFrame}
          items={realScreenWinEd.items}
          logoPosition={logoPosition}
          logoScale={logoScale}
        />
      ) : isDemoActive ? (
        <div style={{ position: 'absolute', inset: 0, zIndex: 20, pointerEvents: 'none' }}>
          <ProductWorkflowDemoStage
            brand={brand}
            workflowDemo={workflowDemo}
            bullets={bullets}
            localFrame={frame - demoStart}
            fps={fps}
            durationFrames={demoEnd - demoStart}
            top={846}
            contextText={`${headline} ${subheadline} ${bullets.join(' ')}`}
            frame={frame}
            timings={timings}
            sceneDirectives={sceneDirectives}
            focusHighlights={focusHighlights}
          />
        </div>
      ) : null}

      {/* 4b. Word-Synchronized Motion Cues (Calendar on "cierre", Ventas -> Administración cards, etc.) */}
      {!isRealScreenActiveEd && (
        <TimedSceneCueLayer
          brand={brand}
          cues={motionCues || []}
          sceneDirectives={sceneDirectives}
          timings={timings}
          frame={frame}
          fps={fps}
          outroStartFrame={outroStartFrame}
          creativeFinish={creativeFinish}
        />
      )}

      {/* 5. Floating Crisp White Karaoke Pill Captions (never overlaps Demo Stage!) */}
      {frame >= hookEndFrame && frame < outroStartFrame && activeSentWords.length > 0 && (
        <KaraokeCaption
          words={activeSentWords}
          currentTimeS={narrTimeS}
          primary={primary}
          secondary={secondary}
          accent={brand.accent_color}
          brandName={brand.name}
          keywords={keywords}
          bottom={isRealScreenActiveEd ? 108 : splitProgress > 0.25 ? 88 : 200}
        />
      )}

      {/* 6. Simplified Luminous Brand + CTA Closing Finale */}
      {frame >= outroStartFrame - 4 && (
        <LuminousBrandEndCard
          brand={brand}
          headline={headline}
          subheadline={subheadline}
          bullets={bullets}
          cta={cta}
          localFrame={Math.max(0, frame - outroStartFrame)}
          totalOutroFrames={Math.max(30, durationInFrames - outroStartFrame)}
          fps={fps}
          logoScale={logoScale}
          creativeFinish={creativeFinish}
        />
      )}
    </AbsoluteFill>
  );
};

export const CreativeReel916: React.FC<ReelCompositionProps> = (props) => {
  if (props.reelStyle === 'editorial_clean_reel') {
    return <EditorialCleanReel916 {...props} />;
  }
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
  sceneMedia,
  workflowDemo,
  creativeFinish = 'dinamico_comercial',
  sceneDirectives,
  motionCues,
  focusHighlights,
  logoPosition,
  logoScale,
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

  // Scene segments for REAL HD moving-people commercial video clips (honoring user-assigned scene media slots first!)
  const videos = Array.isArray(videoClipUrls) ? videoClipUrls.filter(Boolean) : [];
  const photos = photoDataUrls.length > 0 ? photoDataUrls : [''];
  const explicitMedia = Array.isArray(sceneMedia) ? sceneMedia : [];
  const sceneSegments = sents.length > 0
    ? sents.map((s, idx) => {
        const assigned = explicitMedia[idx];
        return {
          from: idx === 0 ? 0 : Math.max(0, Math.round((s.start + off) * fps) - 5),
          to: idx + 1 < sents.length ? Math.round((sents[idx + 1].start + off) * fps) + 5 : outroStartFrame + 10,
          video: assigned ? (assigned.kind === 'video' ? assigned.src : null) : videos.length > 0 ? videos[idx % videos.length] : null,
          photo: assigned && assigned.kind === 'photo' ? assigned.src : photos[idx % photos.length],
          zoomIn: idx % 2 === 0,
        };
      })
    : [{
        from: 0,
        to: outroStartFrame + 10,
        video: explicitMedia[0] ? (explicitMedia[0].kind === 'video' ? explicitMedia[0].src : null) : videos[0] || null,
        photo: explicitMedia[0]?.kind === 'photo' ? explicitMedia[0].src : photos[0],
        zoomIn: true,
      }];

  const hookEndFrame =
    sents.length > 1
      ? Math.max(Math.round(fps * 2.5), Math.round((sents[1].start + off) * fps))
      : Math.round(fps * 4.0);

  // Give moving-people opening problem breathing room, then focus cleanly on the Brief-Driven Product Solution Demo before close!
  const middleSpan = Math.max(48, outroStartFrame - hookEndFrame);
  const openFootageEnd = hookEndFrame + Math.round(middleSpan * 0.20);
  const tabletStart = openFootageEnd;
  const tabletEnd = outroStartFrame - 6;
  const pillsStart = outroStartFrame;
  const pillsEnd = outroStartFrame;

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

  const hasRealScreenExec = Boolean(workflowDemo?.real_screen_data_url);
  const realScreenWinExec = hasRealScreenExec
    ? resolveRealScreenWindowAndTimeline({
        timings,
        fps,
        hookEndFrame,
        outroStartFrame,
        sceneDirectives,
        focusHighlights,
      })
    : null;
  const isRealScreenActiveExec = Boolean(
    realScreenWinExec && frame >= realScreenWinExec.stageStartFrame - 4 && frame <= realScreenWinExec.stageEndFrame + 4,
  );
  const avoidIllustratedExec = Boolean(workflowDemo?.avoid_illustrated_demo);
  const isTabletActive = !hasRealScreenExec && !avoidIllustratedExec && tabletEnd > tabletStart + 15 && frame >= tabletStart && frame <= tabletEnd + 4;
  const isPillsActive = !hasRealScreenExec && !avoidIllustratedExec && pillsEnd > pillsStart + 15 && frame >= pillsStart && frame < pillsEnd + 4;
  // Face-Safe Split-Screen Broadcast Stage: smoothly docks human video into the upper 44% window whenever 3D Tablet or Advantage Cards appear so ZERO graphics EVER cover a person's face!
  const splitEnter = interpolate(frame, [tabletStart - 8, tabletStart + 6], [0, 1], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });
  const splitExit = interpolate(frame, [tabletEnd - 6, tabletEnd + 8], [1, 0], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });
  const splitProgress =
    !hasRealScreenExec && !avoidIllustratedExec && tabletEnd > tabletStart + 20
      ? clamp01(Math.min(splitEnter, splitExit))
      : 0;
  const videoWindowHeight = Math.round(1920 - splitProgress * 1095); // 1920px full-screen -> 825px clean upper face hero!

  return (
    <AbsoluteFill style={{ backgroundColor: secondary, fontFamily: FONT, overflow: 'hidden' }}>
      {/* 1. Background REAL HD Moving-People Video Clips — Face-Safe Upper Window during Graphic Acts! */}
      <div
        style={{
          position: 'absolute',
          top: 0,
          left: 0,
          right: 0,
          height: videoWindowHeight,
          overflow: 'hidden',
        }}
      >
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
          {/* Broadcast Bright Clear-Center Veil: ultra-light edges so video stays vivid & bright! */}
          <AbsoluteFill
            style={{
              background:
                splitProgress > 0.25
                  ? `linear-gradient(180deg, rgba(12,16,28,0.12) 0%, rgba(0,0,0,0) 20%, rgba(0,0,0,0) 84%, rgba(12,16,28,0.20) 100%)`
                  : `linear-gradient(180deg, rgba(12,16,28,0.16) 0%, rgba(0,0,0,0) 16%, rgba(0,0,0,0) 70%, rgba(12,16,28,0.34) 100%)`,
            }}
          />
        </AbsoluteFill>
      </div>

      {/* Face-Safe Luminous Pearl-White Broadcast Studio Deck (slides up cleanly under the video window when 3D Tablet / Advantage Cards show!) */}
      {splitProgress > 0.01 && (() => {
        const { grad, orbLeft, orbRight } = buildBrandGradient(primary, secondary, brand.accent_color, brand.name);
        return (
          <div
            style={{
              position: 'absolute',
              left: 0,
              right: 0,
              top: videoWindowHeight - 10,
              bottom: 0,
              opacity: splitProgress,
              background: 'linear-gradient(180deg, #F7F8FC 0%, #EEF4FA 100%)',
              borderTop: '7px solid transparent',
              borderImage: `${grad} 1`,
              boxShadow: '0 -18px 48px rgba(7,22,64,0.22)',
              zIndex: 8,
              pointerEvents: 'none',
              overflow: 'hidden',
            }}
          >
            <div
              style={{
                position: 'absolute',
                left: -180,
                top: 40,
                width: 620,
                height: 620,
                borderRadius: 999,
                background: `radial-gradient(circle, ${orbLeft}28 0%, transparent 68%)`,
              }}
            />
            <div
              style={{
                position: 'absolute',
                right: -180,
                bottom: -120,
                width: 640,
                height: 640,
                borderRadius: 999,
                background: `radial-gradient(circle, ${orbRight}24 0%, transparent 68%)`,
              }}
            />
          </div>
        );
      })()}

      {/* Broadcast Opening Stinger Wipe + Animated Top Progress Bar */}
      <OpeningLightWipe primary={primary} secondary={secondary} frame={frame} />
      <TopProgressBar primary={primary} frame={frame} durationInFrames={durationInFrames} />

      {/* 2. Top-Right Brand Ribbon + Proportional Official Brand Pill (discrete in middle scenes!) */}
      <div style={{ position: 'absolute', inset: 0, opacity: clamp01(pillOp), zIndex: 30, pointerEvents: 'none' }}>
        <BrandRibbonSvg primary={primary} secondary={secondary} drift={Math.sin(frame / 42)} />
        <BrandPill
          brand={brand}
          opacity={clamp01(pillOp)}
          translateY={(1 - clamp01(pillOp)) * -14}
          logoPosition={logoPosition}
          logoScale={logoScale}
          defaultPosition="top-left"
          mode="pill"
          subtle={frame >= hookEndFrame}
        />
      </div>

      {/* 3. Scene 0 Luminous Situation Card (0-3s: unmistakable client problem — NEVER blocks faces!) */}
      <LuminousHookPill
        brand={brand}
        kicker={workflowDemo?.opening_context_label || kicker}
        lines={[hookOverlay[0] || headline.slice(0, 26), hookOverlay[1] || '']}
        frame={frame}
        hookEndFrame={hookEndFrame}
        fps={fps}
        bottom={200}
      />

      {/* 4. Brief-Driven Product Solution Demo Stage — Single-Copy Real Screen Spotlight OR Illustrated 3-Step Panel! */}
      {isRealScreenActiveExec && workflowDemo && realScreenWinExec ? (
        <RealScreenSpotlightStage
          brand={brand}
          workflowDemo={workflowDemo}
          frame={frame}
          fps={fps}
          stageStartFrame={realScreenWinExec.stageStartFrame}
          stageEndFrame={realScreenWinExec.stageEndFrame}
          items={realScreenWinExec.items}
          logoPosition={logoPosition}
          logoScale={logoScale}
        />
      ) : isTabletActive ? (
        <div style={{ position: 'absolute', inset: 0, zIndex: 20, pointerEvents: 'none' }}>
          <ProductWorkflowDemoStage
            brand={brand}
            workflowDemo={workflowDemo}
            bullets={bullets}
            localFrame={frame - tabletStart}
            fps={fps}
            durationFrames={tabletEnd - tabletStart}
            top={846}
            contextText={`${headline} ${subheadline} ${bullets.join(' ')}`}
            frame={frame}
            timings={timings}
            sceneDirectives={sceneDirectives}
            focusHighlights={focusHighlights}
          />
        </div>
      ) : null}

      {/* 5. Animated Glassmorphic Benefit Pills — cleanly inside Face-Safe Lower Studio Deck! */}
      {isPillsActive && (
        <AnimatedBenefitPills
          bullets={bullets}
          primary={primary}
          localFrame={frame - pillsStart}
          fps={fps}
          durationFrames={pillsEnd - pillsStart}
          top={885}
        />
      )}

      {/* 5b. Word-Synchronized Motion Cues (Calendar on "cierre", Ventas -> Administración cards, etc.) */}
      {!isRealScreenActiveExec && (
        <TimedSceneCueLayer
          brand={brand}
          cues={motionCues || []}
          sceneDirectives={sceneDirectives}
          timings={timings}
          frame={frame}
          fps={fps}
          outroStartFrame={outroStartFrame}
          creativeFinish={creativeFinish}
        />
      )}

      {/* 6. Claude Floating Crisp White Karaoke Subtitles (sits cleanly below lower deck during split scenes — ZERO overlap!) */}
      {frame >= hookEndFrame && frame < outroStartFrame && activeSentWords.length > 0 && (
        <KaraokeCaption
          words={activeSentWords}
          currentTimeS={narrTimeS}
          primary={primary}
          secondary={secondary}
          accent={brand.accent_color}
          brandName={brand.name}
          keywords={keywords}
          bottom={isRealScreenActiveExec ? 108 : splitProgress > 0.25 ? 88 : 188}
        />
      )}

      {/* 7. Universal Claude Luminous White Closing Finale (STANDARD ON 100% OF REELS!) */}
      {frame >= outroStartFrame - 4 && (
        <LuminousBrandEndCard
          brand={brand}
          headline={headline}
          subheadline={subheadline}
          bullets={bullets}
          cta={cta}
          localFrame={Math.max(0, frame - outroStartFrame)}
          totalOutroFrames={Math.max(30, durationInFrames - outroStartFrame)}
          fps={fps}
          logoScale={logoScale}
          creativeFinish={creativeFinish}
        />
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
  const fadeIn = first ? 1 : interpolate(f, [0, 8], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
  const fadeOut = interpolate(f, [Math.max(10, len - 8), len], [1, 0], {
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
          objectPosition: '50% 18%',
          filter: 'brightness(1.09) contrast(1.05) saturate(1.10)',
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

/**
 * Claude Golden Luminous Cover v4.2 (src_ic_Thumb.tsx standard — matching HOJA_PORTADAS_R01_R11 & ARIAS_ERP_R01_PORTADA):
 * REAL photographic frame extracted directly from the Reel video (top 60%, ZERO synthetic AI faces!) +
 * crisp angled 3D Mobile App / Product Screen mockup floating on upper-right +
 * luminous pearl-white lower half (#F7F8FC) with brand bokeh halos, white pill logo, white chip + vector icon,
 * bold deep-navy headline with vibrant gradient focal line, clean slate subtitle, and glowing gradient CTA pill!
 */
const CoverPhoneMockup: React.FC<{
  brand: ReelBrandKitProps;
  grad: string;
  primary: string;
  contextText: string;
  workflowDemo?: ReelWorkflowDemoProps;
  bullets?: string[];
}> = ({ brand, grad, primary, contextText, workflowDemo, bullets = [] }) => {
  const cleanName = String(brand.name || 'Arias CRM')
    .replace(/\biclesia\s+ai\b/gi, 'Iclesia')
    .replace(/\biclesia\b/gi, 'Iclesia');
  const displayBrand = cleanName.toLowerCase() === 'general' ? 'Arias CRM' : cleanName;
  const fallback = resolveFallbackWorkflowSteps(displayBrand, `${brand.tagline || ''} ${contextText}`, bullets);
  const demoTitle = workflowDemo?.demo_title || fallback.demoTitle;
  const steps =
    Array.isArray(workflowDemo?.steps) && workflowDemo!.steps.length >= 2
      ? workflowDemo!.steps.slice(0, 3)
      : fallback.steps;
  const approvedStat = workflowDemo?.approved_stat || null;
  const realScreenUrl = workflowDemo?.real_screen_data_url || null;

  return (
    <div
      style={{
        position: 'absolute',
        right: 46,
        top: 196,
        width: 430,
        height: 825,
        borderRadius: 64,
        background: '#0B1020',
        padding: 13,
        transform: 'rotate(3.6deg)',
        boxShadow: '0 40px 90px rgba(7,22,64,0.40), 0 0 0 3px rgba(255,255,255,0.65)',
      }}
    >
      <div
        style={{
          width: '100%',
          height: '100%',
          borderRadius: 52,
          overflow: 'hidden',
          background: '#FFFFFF',
          display: 'flex',
          flexDirection: 'column',
          fontFamily: FONT,
        }}
      >
        {/* Top bar + Dynamic Island with proportional Brand Logo */}
        <div
          style={{
            background: '#F8FAFC',
            padding: '16px 24px 18px',
            borderBottom: '1px solid #E2E8F0',
            display: 'flex',
            flexDirection: 'column',
            gap: 12,
          }}
        >
          <div style={{ width: 96, height: 20, borderRadius: 10, background: '#0B1020', margin: '0 auto' }} />
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10 }}>
            <div style={{ minWidth: 0 }}>
              {brand.logo_data_url ? (
                <Img
                  src={brand.logo_data_url}
                  style={{ height: 32, maxWidth: 185, objectFit: 'contain', display: 'block' }}
                />
              ) : (
                <div style={{ fontSize: 22, fontWeight: 800, color: '#071640', lineHeight: 1.1 }}>{displayBrand}</div>
              )}
            </div>
            <div
              style={{
                background: '#DCFCE7',
                color: '#15803D',
                padding: '6px 14px',
                borderRadius: 999,
                fontSize: 13,
                fontWeight: 800,
                flexShrink: 0,
              }}
            >
              EN VIVO
            </div>
          </div>
        </div>

        {/* Hero Qualitative Workflow Card (ZERO fabricated numbers — shows approved_stat ONLY if backed!) */}
        <div style={{ padding: '18px 20px', display: 'flex', flexDirection: 'column', gap: 14, flex: 1 }}>
          <div
            style={{
              borderRadius: 24,
              background: grad,
              padding: '20px 22px',
              color: '#FFFFFF',
              boxShadow: `0 14px 30px ${primary}44`,
            }}
          >
            <div style={{ fontSize: 13, fontWeight: 800, opacity: 0.9, letterSpacing: 0.8, textTransform: 'uppercase' }}>
              {truncateWords(workflowDemo?.demo_badge || `ASÍ LO RESUELVE ${displayBrand.toUpperCase()}`, 28)}
            </div>
            <div style={{ fontSize: 24, fontWeight: 800, lineHeight: 1.16, marginTop: 8 }}>
              {truncateWords(demoTitle, 42)}
            </div>
            {approvedStat && (
              <div style={{ fontSize: 16, fontWeight: 700, opacity: 0.96, marginTop: 8 }}>
                {approvedStat.value} · {approvedStat.label}
              </div>
            )}
          </div>

          {workflowDemo?.lot_map_semantic && !realScreenUrl && (
            <LotMapSemanticStrip items={workflowDemo.lot_map_items} compact />
          )}
          {realScreenUrl ? (
            <div
              style={{
                flex: 1,
                borderRadius: 20,
                overflow: 'hidden',
                border: '1.5px solid #E2E8F0',
                background: '#F8FAFC',
              }}
            >
              <Img
                src={realScreenUrl}
                style={{ width: '100%', height: '100%', objectFit: 'cover', objectPosition: '50% 20%' }}
              />
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 12, flex: 1 }}>
              {steps.map((st, idx) => (
                <div
                  key={idx}
                  style={{
                    flex: 1,
                    background: '#F8FAFC',
                    borderRadius: 20,
                    padding: '14px 16px',
                    border: idx === 0 ? `2px solid ${primary}` : '1.5px solid #E2E8F0',
                    display: 'flex',
                    flexDirection: 'column',
                    justifyContent: 'center',
                    gap: 6,
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                    <div style={{ fontSize: 16, fontWeight: 800, color: '#0F172A', lineHeight: 1.15 }}>
                      {truncateWords(st.label, 28)}
                    </div>
                    <span
                      style={{
                        background: '#DCFCE7',
                        color: '#15803D',
                        borderRadius: 999,
                        padding: '4px 10px',
                        fontSize: 11.5,
                        fontWeight: 800,
                        whiteSpace: 'nowrap',
                        flexShrink: 0,
                      }}
                    >
                      ✓ {truncateWords(st.status_badge, 14)}
                    </span>
                  </div>
                  {st.detail && (
                    <div style={{ fontSize: 13.5, fontWeight: 600, color: '#475569', lineHeight: 1.2 }}>
                      {truncateWords(st.detail, 46)}
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export const CreativeReelCover916: React.FC<ReelCompositionProps> = ({
  brand,
  kicker,
  headline,
  subheadline,
  hookOverlay,
  bullets,
  cta,
  photoDataUrls,
  workflowDemo,
  logoPosition,
  logoScale,
}) => {
  const fixBrand = (s: string) =>
    String(s || '')
      .replace(/\biclesia\.ai\b/gi, 'iclesia.ai')
      .replace(/\biclesia\s+ai\b/gi, 'Iclesia')
      .replace(/(^|[^.])\biclesia\b(?!\.ai)/gi, (_m, p: string) => `${p}Iclesia`);

  const primary = brand.primary_color || '#2563EB';
  const secondary = brand.secondary_color || '#071640';
  const { grad, orbLeft, orbRight } = buildBrandGradient(primary, secondary, brand.accent_color, brand.name);
  const rawName = fixBrand(brand.name || 'Arias CRM');
  const cleanName = rawName.toLowerCase() === 'general' ? 'Arias CRM' : rawName;
  const heroPhoto = photoDataUrls[0] || '';
  const line1 = fixBrand(String(hookOverlay[0] || headline.slice(0, 26)).trim());
  const line2 = fixBrand(String(hookOverlay[1] || '').trim());
  const cleanKicker = truncateWords(fixBrand(workflowDemo?.opening_context_label || kicker || cleanName), 30);
  const cleanSub = fixBrand(subheadline || '');
  const cleanCta = truncateWords(fixBrand(cta || brand.default_cta || 'Solicite una demo'), 48);
  const coverCtaMultiLine = cleanCta.length > 24;
  const ctaFontSize = cleanCta.length > 36 ? 28 : coverCtaMultiLine ? 31 : 34;
  const maxLen = Math.max(line1.length, line2.length, 10);
  const titleSize = Math.min(104, Math.max(66, Math.floor(940 / (maxLen * 0.62))));

  return (
    <AbsoluteFill style={{ backgroundColor: '#F7F8FC', fontFamily: FONT, overflow: 'hidden' }}>
      {/* 1. Upper 60% REAL Video Frame (ZERO synthetic AI faces!) smoothly fading into luminous pearl-white */}
      <div style={{ position: 'absolute', top: 0, left: 0, right: 0, height: 1180, overflow: 'hidden' }}>
        {heroPhoto && (
          <Img
            src={heroPhoto}
            style={{
              width: '100%',
              height: '100%',
              objectFit: 'cover',
              objectPosition: '36% 18%',
              filter: 'brightness(1.06) contrast(1.04) saturate(1.08)',
            }}
          />
        )}
        <AbsoluteFill
          style={{
            background:
              'linear-gradient(180deg, rgba(7,22,64,0.26) 0%, rgba(7,22,64,0) 24%, rgba(247,248,252,0) 58%, rgba(247,248,252,0.88) 84%, #F7F8FC 100%)',
          }}
        />
      </div>

      {/* 2. Soft luminous brand bokeh halos in lower corners (exact src_ic_Thumb.tsx atmosphere!) */}
      <div
        style={{
          position: 'absolute',
          left: -220,
          top: 1220,
          width: 640,
          height: 640,
          borderRadius: '50%',
          background: orbLeft,
          opacity: 0.16,
          filter: 'blur(90px)',
        }}
      />
      <div
        style={{
          position: 'absolute',
          right: -240,
          top: 1380,
          width: 680,
          height: 680,
          borderRadius: '50%',
          background: orbRight,
          opacity: 0.16,
          filter: 'blur(100px)',
        }}
      />

      {/* 3. Subtle brand corner swoosh + crisp floating white BrandPill + Claude 3D Angled Product Screen */}
      <BrandRibbonSvg primary={primary} secondary={secondary} />
      <BrandPill
        brand={brand}
        opacity={1}
        logoPosition={logoPosition}
        logoScale={logoScale}
        defaultPosition="top-left"
        mode="pill"
      />
      <CoverPhoneMockup
        brand={brand}
        grad={grad}
        primary={primary}
        contextText={`${cleanKicker} ${line1} ${line2} ${cleanSub}`}
        workflowDemo={workflowDemo}
        bullets={bullets}
      />

      {/* 4. Clean Pearl-White Lower Editorial Lockup (IG/FB 4:5 Safe Zone!) */}
      <div
        style={{
          position: 'absolute',
          left: 66,
          right: 60,
          top: 1068,
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'flex-start',
          gap: 24,
        }}
      >
        {/* Crisp white pill chip with brand gradient checkmark shield icon */}
        <div
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: 16,
            background: '#FFFFFF',
            borderRadius: 999,
            padding: '14px 32px 14px 18px',
            boxShadow: `0 12px 30px ${primary}2E`,
            border: `2px solid ${primary}1F`,
          }}
        >
          <div
            style={{
              width: 48,
              height: 48,
              borderRadius: 24,
              background: grad,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="#FFFFFF" strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round">
              <path d="M12 3.5l7 2.8v5.2c0 4.4-3 7.7-7 9-4-1.3-7-4.6-7-9V6.3z" />
              <path d="M9 12l2.2 2.2 4-4.2" />
            </svg>
          </div>
          <GradText
            gradient={grad}
            style={{
              fontSize: 32,
              fontWeight: 800,
              letterSpacing: 1.8,
              textTransform: 'uppercase',
            }}
          >
            {cleanKicker}
          </GradText>
        </div>

        {/* Bold Navy Headline + Gradient Line 2 (natural sentence case for questions so opening feels authentic!) */}
        {(() => {
          const isQuestionTitle = line1.includes('¿') || line2.includes('?');
          return (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
              <div
                style={{
                  fontSize: isQuestionTitle ? Math.min(titleSize, 82) : titleSize,
                  fontWeight: 800,
                  lineHeight: 1.08,
                  letterSpacing: isQuestionTitle ? -1.4 : -2,
                  color: '#071640',
                  textTransform: isQuestionTitle ? 'none' : 'uppercase',
                }}
              >
                {line1}
              </div>
              {line2 && (
                <GradText
                  gradient={grad}
                  style={{
                    fontSize: isQuestionTitle ? Math.min(titleSize, 82) : titleSize,
                    fontWeight: 800,
                    lineHeight: 1.08,
                    letterSpacing: isQuestionTitle ? -1.4 : -2,
                    textTransform: isQuestionTitle ? 'none' : 'uppercase',
                    display: 'inline-block',
                  }}
                >
                  {line2}
                </GradText>
              )}
            </div>
          );
        })()}

        {/* Clean Slate Subheadline */}
        {cleanSub && (
          <div style={{ fontSize: 38, fontWeight: 600, color: '#475569', lineHeight: 1.26, maxWidth: 920 }}>
            {truncateWords(cleanSub, 95)}
          </div>
        )}

        {/* Glowing Gradient CTA Pill + Brand Name (supports crisp 2-line wrap for mobile readability!) */}
        <div style={{ marginTop: 12, display: 'flex', alignItems: 'center', gap: 24, flexWrap: 'wrap' }}>
          <div
            style={{
              background: grad,
              color: '#FFFFFF',
              padding: coverCtaMultiLine ? '18px 36px' : '22px 48px',
              borderRadius: coverCtaMultiLine ? 28 : 999,
              fontSize: ctaFontSize,
              fontWeight: 800,
              letterSpacing: 0.4,
              lineHeight: 1.18,
              textTransform: 'uppercase',
              textAlign: coverCtaMultiLine ? 'center' : 'left',
              whiteSpace: 'normal',
              textWrap: 'balance',
              boxShadow: `0 16px 38px ${primary}55`,
              maxWidth: coverCtaMultiLine ? 660 : '100%',
            }}
          >
            {cleanCta}
          </div>
          <div style={{ fontSize: 36, fontWeight: 800, color: '#071640', letterSpacing: -0.5 }}>
            {cleanName.toLowerCase().includes('iclesia') ? 'iclesia.ai' : cleanName}
          </div>
        </div>
      </div>
    </AbsoluteFill>
  );
};
