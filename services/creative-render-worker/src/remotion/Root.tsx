import React from 'react';
import { Composition, Still } from 'remotion';
import { CreativeReel916, CreativeReelCover916 } from './CreativeReel';
import type { ReelCompositionProps } from './types';

const DEFAULT_PROPS: ReelCompositionProps = {
  brand: {
    name: 'ARIAS ERP',
    primary_color: '#A71929',
    secondary_color: '#24070B',
    accent_color: '#FDF2F3',
    default_cta: 'Solicite su demostración',
  },
  kicker: 'ARIAS ERP · EL SALVADOR',
  headline: 'Control total de su negocio',
  subheadline: 'Ventas, POS, inventario y facturación electrónica DTE en una sola plataforma.',
  hookOverlay: ['¿TIENE EL CONTROL', 'DE SU NEGOCIO?'],
  bullets: ['Ventas y POS en vivo', 'Inventario exacto', 'Facturación DTE validada'],
  cta: 'Solicite su demostración',
  keywords: ['control', 'ventas', 'inventario', 'ERP', 'DTE'],
  photoDataUrls: [],
  videoClipUrls: [],
  reelStyle: 'executive_focus_reel',
  timings: {
    voice: 'es-GT-AndresNeural',
    offset: 0.25,
    tail: 2.0,
    voice_duration: 18,
    total_duration: 20.5,
    end_from_s: 16.5,
    sentences: [],
    words: [],
  },
};

export const RemotionRoot: React.FC = () => {
  return (
    <>
      <Composition
        id="CreativeReel916"
        component={CreativeReel916 as unknown as React.FC<Record<string, unknown>>}
        width={1080}
        height={1920}
        fps={30}
        durationInFrames={600}
        defaultProps={DEFAULT_PROPS as unknown as Record<string, unknown>}
        calculateMetadata={({ props }) => {
          const p = props as unknown as ReelCompositionProps;
          const secs = Math.max(8, Math.min(140, Number(p?.timings?.total_duration) || 24));
          return {
            durationInFrames: Math.max(240, Math.round(secs * 30)),
            fps: 30,
            width: 1080,
            height: 1920,
          };
        }}
      />
      <Still
        id="CreativeReelCover916"
        component={CreativeReelCover916 as unknown as React.FC<Record<string, unknown>>}
        width={1080}
        height={1920}
        defaultProps={DEFAULT_PROPS as unknown as Record<string, unknown>}
      />
    </>
  );
};
