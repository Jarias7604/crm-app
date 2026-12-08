export interface WordTiming {
  s: number;
  text: string;
  start: number;
  end: number;
}

export interface SentenceTiming {
  index: number;
  text: string;
  start: number;
  end: number;
}

export interface NarrationTimings {
  voice: string;
  offset: number;
  tail: number;
  voice_duration: number;
  total_duration: number;
  end_from_s: number;
  sentences: SentenceTiming[];
  words: WordTiming[];
}

export interface ReelBrandKitProps {
  name: string;
  primary_color: string;
  secondary_color: string;
  accent_color: string;
  logo_data_url?: string | null;
  logo_white_data_url?: string | null;
  tagline?: string | null;
  default_cta: string;
}

export interface ReelCompositionProps {
  brand: ReelBrandKitProps;
  kicker: string;
  headline: string;
  subheadline: string;
  hookOverlay: [string, string];
  bullets: string[];
  cta: string;
  keywords: string[];
  photoDataUrls: string[];
  videoClipUrls?: string[];
  reelStyle?: 'executive_focus_reel' | 'glass_cards_reel' | 'cinema_kpi_reel' | 'executive_tablet_reel';
  timings: NarrationTimings;
}
