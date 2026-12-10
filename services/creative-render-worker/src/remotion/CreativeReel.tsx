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
import type { LogoPosition, ReelBrandKitProps, ReelCompositionProps, WordTiming } from './types';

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
  return (lastSpace >= Math.floor(maxLen * 0.5) ? slice.slice(0, lastSpace) : slice).trim();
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
}> = ({ brand, kicker, headline, subheadline, bullets, cta, localFrame, totalOutroFrames, fps, logoScale = 1 }) => {
  const primary = brand.primary_color || '#0176D3';
  const secondary = brand.secondary_color || '#071640';
  const { grad, orbLeft, orbRight } = buildBrandGradient(primary, secondary, brand.accent_color, brand.name);
  const cleanName = brand.name && brand.name.toLowerCase() !== 'general' ? brand.name : 'Arias CRM';

  // Smooth circular iris wipe reveal (exact src_ic_Reel.tsx clipPath bloom!)
  const rawBg = interpolate(localFrame, [0, 15], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
  const bg = 1 - Math.pow(1 - rawBg, 3);
  const drift = localFrame / Math.max(1, totalOutroFrames);

  // Radiant light-bloom flash peaking cleanly right as the luminous audio chime rings
  const flashOp =
    localFrame < 5
      ? interpolate(localFrame, [0, 4], [0, 0.72], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' })
      : interpolate(localFrame, [4, 20], [0.72, 0], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });

  const logoSp = spring({ frame: Math.max(0, localFrame - 4), fps, config: { damping: 14, mass: 0.8, stiffness: 140 } });
  const headOp = interpolate(localFrame, [10, 22], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
  const subOp = interpolate(localFrame, [16, 28], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
  const calloutSp = spring({ frame: Math.max(0, localFrame - 20), fps, config: { damping: 12, mass: 0.75, stiffness: 150 } });
  const ctaSp = spring({ frame: Math.max(0, localFrame - 28), fps, config: { damping: 13, mass: 0.7, stiffness: 145 } });
  const ctaPulse = 1 + Math.sin(Math.max(0, localFrame - 34) / 9) * 0.018;

  // Continuous diagonal specular shine sweep across CTA button (exact src_ic_Reel.tsx shine!)
  const ctaShine = interpolate(Math.max(0, localFrame - 32) % 66, [0, 38], [-125, 225], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });
  // Specular glint sweeping across the brand logo right after arrival
  const logoGlint = interpolate(localFrame, [12, 36], [-160, 680], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });

  const heroScale = Math.max(0.85, Math.min(1.65, Number(logoScale) || 1));
  const darkInk = '#071640';

  // Floating subtle luminous diamond sparkle motes around outer frame (NEVER touching text)
  const sparkles = [
    { x: 132, y: 290, size: 22, phase: 0 },
    { x: 928, y: 360, size: 26, phase: 1.4 },
    { x: 112, y: 1440, size: 20, phase: 2.8 },
    { x: 942, y: 1380, size: 24, phase: 4.1 },
    { x: 860, y: 220, size: 16, phase: 5.0 },
    { x: 185, y: 1580, size: 18, phase: 0.9 },
  ];

  return (
    <AbsoluteFill
      style={{
        opacity: clamp01(rawBg * 1.4),
        clipPath: `circle(${bg * 150}% at 50% 60%)`,
        backgroundColor: '#F7F8FC',
        fontFamily: FONT,
        overflow: 'hidden',
        zIndex: 38,
      }}
    >
      {/* Drifting soft brand bokeh light halos (exact Claude luminous atmosphere!) */}
      <div
        style={{
          position: 'absolute',
          width: 940,
          height: 940,
          borderRadius: 470,
          left: -360 + drift * 75,
          top: -260,
          background: `radial-gradient(circle, ${orbLeft}55 0%, ${orbLeft}18 46%, transparent 72%)`,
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
          background: `radial-gradient(circle, ${orbRight}50 0%, ${orbRight}16 46%, transparent 72%)`,
          filter: 'blur(48px)',
          pointerEvents: 'none',
        }}
      />
      {/* Top-right & subtle bottom-left signature brand corner ribbons */}
      <BrandRibbonSvg primary={primary} secondary={secondary} drift={drift * 2} variant="finale" />
      <svg
        viewBox="0 0 1080 340"
        style={{ position: 'absolute', bottom: 0, left: 0, width: 1080, height: 340, pointerEvents: 'none', opacity: 0.22 }}
      >
        <path d="M 0 130 C 170 215, 340 280, 560 340 L 0 340 Z" fill={orbLeft} />
        <path d="M 0 215 C 145 268, 280 310, 440 340 L 0 340 Z" fill={orbRight} />
      </svg>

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

      {/* Center Luminous Composition */}
      <AbsoluteFill
        style={{
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          padding: '0 68px 40px',
          textAlign: 'center',
          gap: 26,
        }}
      >
        {/* Huge Crisp Official Logo directly on clean pearl-white stage with specular glint */}
        <div
          style={{
            position: 'relative',
            overflow: 'hidden',
            padding: '14px 36px',
            borderRadius: 36,
            opacity: clamp01(logoSp * 1.3),
            transform: `scale(${(0.82 + 0.18 * logoSp) * heroScale})`,
          }}
        >
          {brand.logo_data_url ? (
            <Img
              src={brand.logo_data_url}
              style={{
                height: 112,
                maxWidth: 620,
                objectFit: 'contain',
                display: 'block',
                filter: 'drop-shadow(0 12px 26px rgba(7, 22, 64, 0.12))',
              }}
            />
          ) : (
            <GradText
              gradient={grad}
              style={{
                fontSize: 78,
                fontWeight: 800,
                letterSpacing: -2,
                textTransform: 'uppercase',
                display: 'inline-block',
              }}
            >
              {cleanName}
            </GradText>
          )}
          <div
            style={{
              position: 'absolute',
              top: -30,
              left: logoGlint,
              width: 110,
              height: 220,
              transform: 'rotate(22deg)',
              background: 'linear-gradient(90deg, transparent, rgba(255,255,255,0.88), transparent)',
              pointerEvents: 'none',
            }}
          />
        </div>

        {/* Bold Navy Headline */}
        <div
          style={{
            fontSize: headline.length > 36 ? 54 : 62,
            fontWeight: 800,
            lineHeight: 1.12,
            letterSpacing: -1.4,
            color: darkInk,
            maxWidth: 920,
            opacity: headOp,
            transform: `translateY(${(1 - headOp) * 26}px)`,
          }}
        >
          {headline}
        </div>

        {/* Clean Slate Subheadline */}
        {subheadline && (
          <div
            style={{
              fontSize: 33,
              fontWeight: 600,
              lineHeight: 1.32,
              color: '#475569',
              maxWidth: 860,
              opacity: subOp,
              transform: `translateY(${(1 - subOp) * 20}px)`,
            }}
          >
            {subheadline}
          </div>
        )}

        {/* Giant Luminous Brand-Gradient Impact Offer Callout + Non-Duplicate Trust Badges */}
        {(() => {
          const ctaNorm = norm(cta);
          const headNorm = norm(headline);
          const cand1 = String(bullets[0] || '').trim();
          const cand2 = String(kicker || '').trim();
          const calloutLabel =
            cand1 && cand1.length <= 28 && norm(cand1) !== ctaNorm && norm(cand1) !== headNorm
              ? cand1
              : cand2 && cand2.length <= 28 && norm(cand2) !== ctaNorm && norm(cand2) !== headNorm
                ? cand2
                : '';
          const visibleChips = bullets.filter((b) => norm(b) !== norm(calloutLabel)).slice(0, 3);
          return (
            <>
              {calloutLabel && (
                <div
                  style={{
                    marginTop: 6,
                    opacity: clamp01(calloutSp * 1.4),
                    transform: `scale(${0.74 + 0.26 * calloutSp})`,
                  }}
                >
                  <GradText
                    gradient={grad}
                    style={{
                      fontSize: calloutLabel.length > 22 ? 54 : 68,
                      fontWeight: 800,
                      letterSpacing: -1.6,
                      lineHeight: 1.06,
                      textTransform: 'uppercase',
                      display: 'inline-block',
                    }}
                  >
                    {calloutLabel}
                  </GradText>
                </div>
              )}

              {/* Crisp Luminous White Trust Badges (ZERO duplicate text with callout above!) */}
              {visibleChips.length > 0 && (
                <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'center', gap: 14, maxWidth: 940, marginTop: 4 }}>
                  {visibleChips.map((b, bi) => {
                    const chipSp = spring({
                      frame: Math.max(0, localFrame - 16 - bi * 4),
                      fps,
                      config: { damping: 14, stiffness: 150 },
                    });
                    return (
                      <div
                        key={bi}
                        style={{
                          background: 'rgba(255,255,255,0.96)',
                          border: `2px solid ${primary}28`,
                          borderRadius: 999,
                          padding: '12px 24px',
                          color: darkInk,
                          fontSize: 24,
                          fontWeight: 700,
                          boxShadow: '0 10px 26px rgba(7, 22, 64, 0.08)',
                          opacity: chipSp,
                          transform: `translateY(${(1 - chipSp) * 16}px)`,
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: 10,
                        }}
                      >
                        <span style={{ color: primary, fontWeight: 800 }}>✓</span>
                        <span>{truncateWords(b, 38)}</span>
                      </div>
                    );
                  })}
                </div>
              )}
            </>
          );
        })()}

        {/* Signature Gradient CTA Pill Button with Continuous Diagonal White Light Shine Sweep (allows crisp 2-line mobile wrap!) */}
        {(() => {
          const endCtaText = truncateWords(cta || brand.default_cta || 'Solicite una demo', 48);
          const isMultiLineCta = endCtaText.length > 24;
          const endCtaFont = endCtaText.length > 36 ? 34 : isMultiLineCta ? 40 : 42;
          const endCtaPad = isMultiLineCta ? '26px 46px' : '28px 62px';
          return (
            <div
              style={{
                position: 'relative',
                overflow: 'hidden',
                marginTop: 18,
                background: grad,
                borderRadius: isMultiLineCta ? 36 : 999,
                padding: endCtaPad,
                maxWidth: isMultiLineCta ? 760 : 880,
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 20,
                boxShadow: `0 22px 54px ${primary}58, 0 0 0 3px rgba(255,255,255,0.65) inset`,
                opacity: clamp01(ctaSp * 1.4),
                transform: `scale(${(0.7 + 0.3 * ctaSp) * ctaPulse})`,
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
                  maxWidth: 600,
                }}
              >
                {endCtaText}
              </span>
              <span
                style={{
                  width: 48,
                  height: 48,
                  borderRadius: 999,
                  background: 'rgba(255,255,255,0.22)',
                  border: '2px solid rgba(255,255,255,0.82)',
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  color: '#FFFFFF',
                  fontSize: 28,
                  fontWeight: 800,
                  flexShrink: 0,
                }}
              >
                →
              </span>
              {/* Continuous diagonal specular light shine (exact src_ic_Reel.tsx!) */}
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

        <div style={{ fontSize: 21, fontWeight: 600, color: '#64748B', marginTop: 4 }}>
          {cleanName.replace(/\biclesia\s+ai\b/i, 'Iclesia')} · Calidad comercial Full HD
        </div>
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
  const fontSize = Math.min(72, Math.max(48, Math.floor(860 / (maxLen * 0.62))));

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
        {kicker.slice(0, 28)}
      </div>

      <div
        style={{
          position: 'relative',
          overflow: 'hidden',
          width: '100%',
          background: 'rgba(255, 255, 255, 0.94)',
          borderRadius: 40,
          padding: '38px 46px 42px',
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
            lineHeight: 1.08,
            letterSpacing: -1.6,
            color: '#071640',
            textTransform: 'uppercase',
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
                lineHeight: 1.08,
                letterSpacing: -1.6,
                textTransform: 'uppercase',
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
}> = ({
  brand,
  opacity,
  translateY = 0,
  logoPosition,
  logoScale = 1,
  defaultPosition = 'top-left',
  mode = 'pill',
}) => {
  const cleanName = brand.name && brand.name.toLowerCase() !== 'general' ? brand.name : 'Arias CRM';
  const clampedScale = Math.max(0.75, Math.min(1.8, Number(logoScale) || 1));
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
          opacity,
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
                height: 66,
                maxWidth: 360,
                objectFit: 'contain',
                opacity: 0.98,
                ...(hasNativeWhite ? {} : { filter: 'brightness(0) invert(1)' }),
              }}
            />
          ) : (
            <div
              style={{
                fontFamily: FONT,
                fontSize: 40,
                fontWeight: 800,
                letterSpacing: 2.5,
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
    <div style={{ ...posStyle, opacity, zIndex: 32, pointerEvents: 'none' }}>
      <div
        style={{
          transform: `translateY(${translateY}px) scale(${clampedScale})`,
          transformOrigin: `${originX} ${originY}`,
          background: 'rgba(255,255,255,0.96)',
          borderRadius: 999,
          padding: '14px 30px',
          display: 'flex',
          alignItems: 'center',
          gap: 12,
          boxShadow: '0 14px 36px rgba(15, 23, 42, 0.24), inset 0 1px 0 rgba(255,255,255,1)',
          border: `2px solid ${brand.primary_color}28`,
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
                width: 36,
                height: 36,
                borderRadius: 999,
                background: brand.primary_color,
                color: '#FFFFFF',
                fontFamily: FONT,
                fontWeight: 800,
                fontSize: 20,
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
                fontSize: 27,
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
}> = ({ brand, localFrame, fps, durationFrames, top = 870, contextText = '' }) => {
  const enter = spring({ frame: localFrame, fps, config: { damping: 14, stiffness: 110 } });
  const exit = interpolate(localFrame, [Math.max(10, durationFrames - 12), durationFrames], [1, 0], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });
  const op = Math.min(enter, exit);
  const floatY = Math.sin(localFrame / 18) * 5;
  const cleanName = (brand.name && brand.name.toLowerCase() !== 'general' ? brand.name : 'Arias').slice(0, 14);
  const hay = `${brand.name || ''} ${brand.tagline || ''} ${contextText}`
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
  const isChurch = /\b(iglesia|iclesia|church|ministerio|pastor|comunidad|culto|diezmo|congregacion)\b/.test(hay);
  const isHealth = /\b(clinica|medico|doctor|dental|dentista|farmacia|salud|paciente)\b/.test(hay);
  const isMarketingCrm =
    /\b(meta ads|social planning|capi|whatsapp|creative agent|reels?|flyers?|agencia|pauta|leads?|crm)\b/.test(hay);
  const isErp = /\b(erp|pos|inventario|bodega|dte|hacienda|factura|caja|compras|ventas|contabilidad|cobros)\b/.test(hay);
  const sidebarItems = isChurch
    ? ['Comunidad', 'Miembros', 'Eventos', 'Grupos', 'Ofrendas']
    : isHealth
      ? ['Citas hoy', 'Pacientes', 'Expedientes', 'Recetas', 'Seguimiento']
      : isMarketingCrm
        ? ['Meta Ads · CAPI', 'Social Planning', 'WhatsApp IA 24/7', 'Creative Agent', 'Ventas CRM']
        : isErp
          ? ['Ventas / POS', 'Inventario', 'Compras', 'Cuentas x Cobrar', 'Reportes']
          : ['Inicio', 'Clientes', 'Servicios', 'Agenda', 'Resultados'];
  const headerTitle = isChurch
    ? 'Panel Ministerial'
    : isHealth
      ? 'Agenda Clínica'
      : isMarketingCrm
        ? 'Ecosistema Comercial IA'
        : 'Resumen Ejecutivo';
  const kpi1 = isChurch
    ? { label: 'Miembros activos', val: '1,240', delta: '+14%' }
    : isHealth
      ? { label: 'Citas confirmadas', val: '98.5%', delta: '+22%' }
      : isMarketingCrm
        ? { label: 'Ahorro en pauta', val: '-60%', delta: 'CAPI Auto' }
        : isErp
          ? { label: 'Ventas del día', val: '$12,480', delta: '+18%' }
          : { label: 'Crecimiento', val: '+34%', delta: 'Mensual' };
  const kpi2 = isChurch
    ? { label: 'Asistencia', val: '96.2%', delta: 'En alza' }
    : isHealth
      ? { label: 'Satisfacción', val: '4.9 ★', delta: 'Óptimo' }
      : isMarketingCrm
        ? { label: 'WhatsApp IA 24/7', val: '99.4%', delta: 'En vivo' }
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

  // Dynamic camera pan & zoom directed right onto the active focused area on the dashboard (ARIAS_ERP_R01 style!)
  const zoomTarget = focusPhase === 0 ? { x: 26, y: 18 } : focusPhase === 1 ? { x: -32, y: 18 } : { x: 0, y: -22 };
  const zoomScale = 1.0 + 0.11 * focusPop;

  const focusBadges = isChurch
    ? ['● EN VIVO · +14% Miembros', '✓ 96.2% Asistencia activa', '↗ Crecimiento ministerial']
    : isHealth
      ? ['● EN VIVO · 98.5% Citas', '✓ Atención 4.9 ★ verificada', '↗ Agenda optimizada']
      : isMarketingCrm
        ? ['● CAPI AUTO · -60% Pauta', '✓ WhatsApp IA 24/7 activo', '↗ Más leads calificados']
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

          {/* Animated Dual Bar + Smooth SVG Growth Trendline Chart with glowing Focus Ring on Phase 2 */}
          <div
            style={{
              flex: 1,
              position: 'relative',
              background: focusPhase === 2 ? '#FFF5F6' : '#FFFFFF',
              borderRadius: 16,
              border: focusPhase === 2 ? `3.5px solid ${brand.primary_color}` : '1.5px solid #E2E8F0',
              boxShadow: focusPhase === 2 ? `0 0 ${Math.round(28 * pulseGlow)}px ${brand.primary_color}88` : '0 4px 14px rgba(15,23,42,0.04)',
              padding: '22px 22px 18px 22px',
              display: 'flex',
              alignItems: 'flex-end',
              gap: 16,
              overflow: 'hidden',
            }}
          >
            {/* Subtle horizontal studio chart gridlines */}
            {[28, 56, 84].map((pct) => (
              <div
                key={pct}
                style={{
                  position: 'absolute',
                  left: 18,
                  right: 18,
                  bottom: `${pct}%`,
                  height: 1,
                  background: '#E2E8F0',
                  opacity: 0.7,
                }}
              />
            ))}
            {bars.map((ratio, idx) => {
              const grow = spring({
                frame: Math.max(0, localFrame - 5 - idx * 3),
                fps,
                config: { damping: 14, stiffness: 120 },
              });
              const isPeak = idx >= bars.length - 2;
              return (
                <div
                  key={idx}
                  style={{
                    flex: 1,
                    position: 'relative',
                    zIndex: 2,
                    height: `${Math.round(ratio * grow * 100)}%`,
                    minHeight: 16,
                    borderRadius: '10px 10px 4px 4px',
                    background: isPeak
                      ? `linear-gradient(180deg, ${liftAccentForDarkVideo(brand.primary_color)} 0%, ${brand.primary_color} 100%)`
                      : `linear-gradient(180deg, ${brand.primary_color}75 0%, ${brand.primary_color}38 100%)`,
                    boxShadow: isPeak ? `0 6px 16px ${brand.primary_color}55` : 'none',
                  }}
                />
              );
            })}
            {/* Smooth SVG growth trendline with glowing white-centered data nodes */}
            <svg
              viewBox="0 0 600 180"
              preserveAspectRatio="none"
              style={{ position: 'absolute', inset: '18px 20px', width: 'calc(100% - 40px)', height: 'calc(100% - 36px)', zIndex: 4, pointerEvents: 'none' }}
            >
              <path
                d="M 28 130 C 120 112, 200 116, 290 80 C 375 48, 460 54, 572 16"
                fill="none"
                stroke="#0F172A"
                strokeWidth="4.5"
                strokeLinecap="round"
                opacity={clamp01(interpolate(localFrame, [10, 26], [0, 0.85], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' }))}
              />
              {[[28, 130], [290, 80], [572, 16]].map(([cx, cy], ni) => (
                <g key={ni} opacity={clamp01(interpolate(localFrame, [12 + ni * 5, 22 + ni * 5], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' }))}>
                  <circle cx={cx} cy={cy} r="9" fill={brand.primary_color} />
                  <circle cx={cx} cy={cy} r="4.5" fill="#FFFFFF" />
                </g>
              ))}
            </svg>
          </div>
        </div>
      </div>
      {/* Specular diagonal studio glass reflection overlay */}
      <div
        style={{
          position: 'absolute',
          inset: 16,
          borderRadius: 22,
          pointerEvents: 'none',
          background: 'linear-gradient(125deg, rgba(255,255,255,0.16) 0%, rgba(255,255,255,0.03) 34%, transparent 50%)',
        }}
      />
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
        zIndex: 28,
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
  logoPosition,
  logoScale,
  timings,
}) => {
  const frame = useCurrentFrame();
  const { fps, durationInFrames } = useVideoConfig();
  const primary = brand.primary_color || '#A71929';
  const secondary = brand.secondary_color || '#24070B';
  const off = timings.offset ?? 0.25;

  const sents = timings.sentences || [];
  const videos = Array.isArray(videoClipUrls) ? videoClipUrls.filter(Boolean) : [];
  const photos = photoDataUrls.length > 0 ? photoDataUrls : [''];
  const explicitMedia = Array.isArray(sceneMedia) ? sceneMedia : [];

  const outroStartFrame = Math.min(
    durationInFrames - Math.round(fps * 3.0),
    Math.max(Math.round(fps * 4), Math.round((timings.end_from_s || timings.total_duration - 4) * fps)),
  );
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
        {/* Ultra-clean broadcast top & bottom edge vignette ONLY — faces & center stay 100% BRIGHT HD! */}
        <AbsoluteFill
          style={{
            background: `linear-gradient(180deg, rgba(10,14,24,0.30) 0%, rgba(10,14,24,0) 16%, rgba(10,14,24,0) 64%, rgba(10,14,24,0.62) 100%)`,
          }}
        />
      </AbsoluteFill>

      <OpeningLightWipe primary={primary} secondary={secondary} frame={frame} />
      <TopProgressBar primary={primary} frame={frame} durationInFrames={durationInFrames} />

      {/* 2. Configurable Floating Official Brand Pill (fades cleanly as Luminous End Card opens!) */}
      <BrandPill
        brand={brand}
        opacity={clamp01(interpolate(frame, [outroStartFrame - 8, outroStartFrame], [1, 0], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' }))}
        logoPosition={logoPosition}
        logoScale={logoScale}
        defaultPosition="top-left"
        mode="pill"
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
  const sents = timings.sentences || [];
  const videos = Array.isArray(videoClipUrls) ? videoClipUrls.filter(Boolean) : [];
  const photos = photoDataUrls.length > 0 ? photoDataUrls : [''];
  const explicitMedia = Array.isArray(sceneMedia) ? sceneMedia : [];

  const outroStartFrame = Math.min(
    durationInFrames - Math.round(fps * 3.0),
    Math.max(Math.round(fps * 4), Math.round((timings.end_from_s || timings.total_duration - 4) * fps)),
  );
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

      {/* Configurable Brand Pill (fades cleanly before Luminous End Card opens!) */}
      <BrandPill
        brand={brand}
        opacity={clamp01(interpolate(frame, [outroStartFrame - 8, outroStartFrame], [1, 0], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' }))}
        logoPosition={logoPosition}
        logoScale={logoScale}
        defaultPosition="top-left"
        mode="pill"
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
  logoPosition,
  logoScale,
  timings,
}) => {
  const frame = useCurrentFrame();
  const { fps, durationInFrames } = useVideoConfig();
  const primary = brand.primary_color || '#2563EB';
  const secondary = brand.secondary_color || '#071640';
  const { grad } = buildBrandGradient(primary, secondary, brand.accent_color, brand.name);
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

  // Floating gradient Feature Badge (exact src_ic_Reel.tsx Badge!) during middle act
  const badgeStart = hookEndFrame + Math.round((outroStartFrame - hookEndFrame) * 0.28);
  const badgeEnd = Math.min(outroStartFrame - 12, badgeStart + Math.round(fps * 3.8));
  const badgeText = truncateWords(bullets[0] || kicker, 30);

  return (
    <AbsoluteFill style={{ backgroundColor: secondary, fontFamily: FONT, overflow: 'hidden' }}>
      {/* 1. Full-Bleed Bright Moving Footage with Claude Keyword Camera Punch Zoom (scale 1 + punch*0.075) */}
      <AbsoluteFill style={{ transform: `scale(${1 + punch * 0.075})` }}>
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
        {/* Exact Iclesia subtle top/bottom edge veil — faces stay 100% sunlit & unobstructed */}
        <AbsoluteFill
          style={{
            background: 'linear-gradient(180deg, rgba(7,22,64,0.26) 0%, rgba(7,22,64,0) 16%, rgba(7,22,64,0) 56%, rgba(7,22,64,0.40) 100%)',
          }}
        />
      </AbsoluteFill>

      <OpeningLightWipe primary={primary} secondary={secondary} frame={frame} />
      <TopProgressBar primary={primary} frame={frame} durationInFrames={durationInFrames} />

      {/* 2. Floating Crisp White LogoPill (top-left by default, customizable!) */}
      <BrandPill
        brand={brand}
        opacity={clamp01(pillOp)}
        translateY={(1 - clamp01(pillOp)) * -16}
        logoPosition={logoPosition}
        logoScale={logoScale}
        defaultPosition="top-left"
        mode="pill"
      />

      {/* 3. Opening Luminous White Hook Pill (lower third — never blocks faces!) */}
      <LuminousHookPill
        brand={brand}
        kicker={kicker}
        lines={[hookOverlay[0] || headline.slice(0, 26), hookOverlay[1] || '']}
        frame={frame}
        hookEndFrame={hookEndFrame}
        fps={fps}
        bottom={240}
      />

      {/* 4. Floating Gradient Feature Badge (exact src_ic_Reel.tsx Badge!) */}
      {badgeEnd > badgeStart + 18 && frame >= badgeStart && frame <= badgeEnd && (() => {
        const bf = frame - badgeStart;
        const blen = badgeEnd - badgeStart;
        const bs = spring({ frame: bf, fps, config: { damping: 14, mass: 0.65, stiffness: 150 } });
        const bo = interpolate(bf, [blen - 8, blen], [1, 0], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
        return (
          <div
            style={{
              position: 'absolute',
              left: 0,
              right: 0,
              bottom: 430,
              display: 'flex',
              justifyContent: 'center',
              opacity: clamp01(bo),
              zIndex: 27,
              pointerEvents: 'none',
            }}
          >
            <div
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 16,
                background: grad,
                borderRadius: 999,
                padding: '14px 32px 14px 16px',
                boxShadow: `0 16px 36px ${primary}55`,
                transform: `scale(${0.75 + 0.25 * bs})`,
                opacity: clamp01(bs * 1.4),
              }}
            >
              <div
                style={{
                  width: 44,
                  height: 44,
                  borderRadius: 22,
                  background: '#FFFFFF',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                <svg width="24" height="24" viewBox="0 0 24 24">
                  <path d="M5 12.5l4.2 4.2L19 7" fill="none" stroke={primary} strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
              </div>
              <span style={{ fontFamily: FONT, fontWeight: 800, fontSize: 34, color: '#FFFFFF' }}>{badgeText}</span>
            </div>
          </div>
        );
      })()}

      {/* 5. Claude Floating Crisp White Karaoke Pill Captions */}
      {frame >= hookEndFrame && frame < outroStartFrame && activeSentWords.length > 0 && (
        <KaraokeCaption
          words={activeSentWords}
          currentTimeS={narrTimeS}
          primary={primary}
          secondary={secondary}
          accent={brand.accent_color}
          brandName={brand.name}
          keywords={keywords}
          bottom={200}
        />
      )}

      {/* 6. Universal Claude Luminous White Closing Finale */}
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

  const isTabletActive = tabletEnd > tabletStart + 15 && frame >= tabletStart && frame <= tabletEnd + 4;
  const isPillsActive = pillsEnd > pillsStart + 15 && frame >= pillsStart && frame < pillsEnd + 4;
  // Face-Safe Split-Screen Broadcast Stage: smoothly docks human video into the upper 44% window whenever 3D Tablet or Advantage Cards appear so ZERO graphics EVER cover a person's face!
  const splitEnter = interpolate(frame, [tabletStart - 8, tabletStart + 6], [0, 1], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });
  const splitExit = interpolate(frame, [pillsEnd - 6, pillsEnd + 8], [1, 0], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });
  const splitProgress =
    tabletEnd > tabletStart + 15 || pillsEnd > pillsStart + 15 ? clamp01(Math.min(splitEnter, splitExit)) : 0;
  const videoWindowHeight = Math.round(1920 - splitProgress * 1070); // 1920px full-screen -> 850px clean upper face hero!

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
          {/* Broadcast Bright Clear-Center Veil: ZERO muddy opacity over faces — crisp sunlit look! */}
          <AbsoluteFill
            style={{
              background:
                splitProgress > 0.25
                  ? `linear-gradient(180deg, rgba(12,16,28,0.22) 0%, rgba(0,0,0,0) 20%, rgba(0,0,0,0) 82%, rgba(12,16,28,0.34) 100%)`
                  : `linear-gradient(180deg, rgba(12,16,28,0.28) 0%, rgba(0,0,0,0) 15%, rgba(0,0,0,0) 68%, rgba(12,16,28,0.58) 100%)`,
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

      {/* 2. Top-Right Brand Ribbon + Configurable Official Brand Pill */}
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
        />
      </div>

      {/* 3. Scene 0 Claude Luminous White Floating Hook Pill (NEVER blocks faces!) */}
      <LuminousHookPill
        brand={brand}
        kicker={kicker}
        lines={[hookOverlay[0] || headline.slice(0, 26), hookOverlay[1] || '']}
        frame={frame}
        hookEndFrame={hookEndFrame}
        fps={fps}
        bottom={200}
      />

      {/* 4. Centerpiece Animated 3D Brand Tablet Mockup — cleanly inside Face-Safe Lower Studio Deck! */}
      {isTabletActive && (
        <div style={{ position: 'absolute', inset: 0, zIndex: 20, pointerEvents: 'none' }}>
          <AnimatedTablet3D
            brand={brand}
            localFrame={frame - tabletStart}
            fps={fps}
            durationFrames={tabletEnd - tabletStart}
            top={895}
            contextText={`${headline} ${subheadline} ${bullets.join(' ')}`}
          />
        </div>
      )}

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
          bottom={splitProgress > 0.25 ? 88 : 188}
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
          filter: 'brightness(1.07) contrast(1.04) saturate(1.09)',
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
}> = ({ brand, grad, primary, contextText }) => {
  const hay = `${brand.name || ''} ${brand.tagline || ''} ${contextText}`.toLowerCase();
  const isChurch = /\b(iglesia|iclesia|church|pastor|ministerio|culto|diezmo|ofrenda|congregacion|parroquia|eclesiastica)\b/.test(hay);
  const isHealth = /\b(clinic|medic|doctor|dental|dentist|farmacia|salud|paciente)\b/.test(hay);
  const cleanName = String(brand.name || 'Arias CRM')
    .replace(/\biclesia\s+ai\b/gi, 'Iclesia')
    .replace(/\biclesia\b/gi, 'Iclesia');
  const displayBrand = cleanName.toLowerCase() === 'general' ? 'Arias CRM' : cleanName;

  const isChurchVolunteers = isChurch && /\b(voluntari|equipo|sirve|turno|domingo|coordin|sabado)\b/.test(
    hay.normalize('NFD').replace(/[\u0300-\u036f]/g, ''),
  );

  const tiles = isChurchVolunteers
    ? [
        { title: 'Voluntarios', val: 'Confirmados' },
        { title: 'Turnos Domingo', val: '100% cubierto' },
        { title: 'Recordatorios', val: 'Automáticos' },
        { title: 'Equipos', val: 'Al día ✓' },
      ]
    : isChurch
      ? [
          { title: 'Radar Pastoral', val: 'Al día' },
          { title: 'Niños Seguro', val: 'QR / NFC' },
          { title: 'Visitantes', val: '18 nuevos' },
          { title: 'Ofrendas', val: 'Reportes' },
        ]
      : isHealth
        ? [
            { title: 'Citas hoy', val: '98.5%' },
            { title: 'Pacientes', val: 'Al día' },
            { title: 'Recordatorios', val: 'Auto' },
            { title: 'Reportes', val: 'En vivo' },
          ]
        : [
            { title: 'Ventas POS', val: '$12.4k' },
            { title: 'Inventario', val: '99.4%' },
            { title: 'Facturas DTE', val: 'Sellado ✓' },
            { title: 'Reportes', val: 'En vivo' },
          ];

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
        {/* Top bar + Dynamic Island */}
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
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <div>
              <div style={{ fontSize: 22, fontWeight: 800, color: '#071640', lineHeight: 1.1 }}>{displayBrand}</div>
              <div style={{ fontSize: 14, fontWeight: 600, color: '#64748B', marginTop: 2 }}>
                {isChurch ? 'Gestión ministerial en vivo' : isHealth ? 'Agenda clínica en vivo' : 'Control comercial en vivo'}
              </div>
            </div>
            <div
              style={{
                background: '#DCFCE7',
                color: '#15803D',
                padding: '6px 14px',
                borderRadius: 999,
                fontSize: 13,
                fontWeight: 800,
              }}
            >
              ACTIVO
            </div>
          </div>
        </div>

        {/* Hero KPI Gradient Card */}
        <div style={{ padding: '20px 22px', display: 'flex', flexDirection: 'column', gap: 18, flex: 1 }}>
          <div
            style={{
              borderRadius: 24,
              background: grad,
              padding: '22px 24px',
              color: '#FFFFFF',
              boxShadow: `0 14px 30px ${primary}44`,
            }}
          >
            <div style={{ fontSize: 15, fontWeight: 700, opacity: 0.9 }}>
              {isChurch ? 'Asistencia & Cuidado' : 'Indicador en Vivo'}
            </div>
            <div style={{ fontSize: 46, fontWeight: 800, lineHeight: 1.08, marginTop: 6 }}>
              {isChurch ? '96.4%' : '+34%'}
            </div>
            <div style={{ fontSize: 15, fontWeight: 600, opacity: 0.94, marginTop: 4 }}>
              {isChurch ? 'Familias conectadas cada domingo' : 'Crecimiento mensual verificado'}
            </div>
          </div>

          {/* 2x2 Feature Cards Grid */}
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 14 }}>
            {tiles.map((tl, idx) => (
              <div
                key={idx}
                style={{
                  background: '#F8FAFC',
                  borderRadius: 20,
                  padding: '16px 16px',
                  border: '1.5px solid #E2E8F0',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 8,
                }}
              >
                <div
                  style={{
                    width: 30,
                    height: 30,
                    borderRadius: 15,
                    background: `${primary}1F`,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                >
                  <div style={{ width: 12, height: 12, borderRadius: 6, background: primary }} />
                </div>
                <div style={{ fontSize: 17, fontWeight: 800, color: '#0F172A', lineHeight: 1.15 }}>{tl.title}</div>
                <div style={{ fontSize: 15, fontWeight: 700, color: primary }}>{tl.val}</div>
              </div>
            ))}
          </div>

          {/* Clean Growth Bars Card */}
          <div
            style={{
              flex: 1,
              background: '#F8FAFC',
              borderRadius: 20,
              border: '1.5px solid #E2E8F0',
              padding: '16px 18px',
              display: 'flex',
              alignItems: 'flex-end',
              gap: 14,
            }}
          >
            {[0.4, 0.56, 0.48, 0.72, 0.85, 0.96].map((hRatio, idx) => (
              <div
                key={idx}
                style={{
                  flex: 1,
                  height: `${Math.round(hRatio * 100)}%`,
                  borderRadius: '8px 8px 3px 3px',
                  background: idx >= 4 ? grad : `${primary}44`,
                }}
              />
            ))}
          </div>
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
  cta,
  photoDataUrls,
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
  const cleanKicker = truncateWords(fixBrand(kicker || cleanName), 30);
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

        {/* Bold Navy Headline + Gradient Line 2 */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
          <div
            style={{
              fontSize: titleSize,
              fontWeight: 800,
              lineHeight: 1.04,
              letterSpacing: -2,
              color: '#071640',
              textTransform: 'uppercase',
            }}
          >
            {line1}
          </div>
          {line2 && (
            <GradText
              gradient={grad}
              style={{
                fontSize: titleSize,
                fontWeight: 800,
                lineHeight: 1.04,
                letterSpacing: -2,
                textTransform: 'uppercase',
                display: 'inline-block',
              }}
            >
              {line2}
            </GradText>
          )}
        </div>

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
