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

export interface ShotPlanEntry {
  start_s: number;
  scene_index: number;
  /** 0 = establishing framing; 1+ = punch-in on the focus zone of the SAME scene clip. */
  sub: number;
}

export interface NarrationTimings {
  voice: string;
  offset: number;
  tail: number;
  voice_duration: number;
  total_duration: number;
  end_from_s: number;
  cut_times_s?: number[];
  /** v4: one entry per visual shot, each locked to the phrase (scene) being spoken. */
  shot_plan?: ShotPlanEntry[];
  sentences: SentenceTiming[];
  words: WordTiming[];
}

export interface ReelBrandKitProps {
  id?: string | null;
  name: string;
  primary_color: string;
  secondary_color: string;
  accent_color: string;
  gradient_end_color?: string | null;
  website_domain?: string | null;
  industry?: string | null;
  font_family?: string | null;
  language?: string | null;
  country?: string | null;
  logo_data_url?: string | null;
  logo_white_data_url?: string | null;
  signature_data_url?: string | null;
  tagline?: string | null;
  default_cta: string;
}

export type LogoPosition = 'top-left' | 'top-center' | 'top-right' | 'bottom-left' | 'bottom-right';
export type CreativeFinish = 'limpio' | 'dinamico_comercial' | 'sobrio';
export type SceneVisualEntrance = 'fade' | 'slide' | 'highlight';
export type CommercialSfxId = 'none' | 'click' | 'notification' | 'transition' | 'confirm';
export type FocusHighlightMode = 'auto' | 'manual' | 'off';

export interface FocusZoneRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface SceneFocusHighlight {
  id: string;
  label: string;
  scene_index: number;
  order: number;
  zone: FocusZoneRect;
  panel_step_index?: number;
  trigger_word?: string | null;
  start_offset_ms?: number | null;
  zoom_pan: boolean;
  zoom_scale?: number;
  border_style?: 'trace_glow' | 'pulse_frame' | 'corner_brackets';
  enabled?: boolean;
  source?: 'auto' | 'vision' | 'manual';
}

export interface SceneSfxDirective {
  sfx_id: CommercialSfxId;
  trigger_word?: string | null;
  offset_ms?: number;
  volume?: number;
  enabled?: boolean;
}

export interface TimedMotionCue {
  id: string;
  kind: 'calendar' | 'role_card' | 'status_pill';
  title: string;
  subtitle?: string;
  badge?: string;
  trigger_word: string;
  scene_index: number;
  order?: number;
  entrance?: SceneVisualEntrance;
  sfx_id?: CommercialSfxId;
  accent_variant?: 'brand' | 'available' | 'reserved' | 'sold';
}

export interface ReelSceneDirectiveProps {
  index: number;
  visual_entrance?: SceneVisualEntrance;
  sfx?: SceneSfxDirective;
  motion_cues?: TimedMotionCue[];
  focus_highlight_mode?: FocusHighlightMode;
  focus_highlights?: SceneFocusHighlight[];
}

export interface ReelWorkflowDemoStepProps {
  label: string;
  detail: string;
  status_badge: string;
}

export interface ReelWorkflowDemoProps {
  opening_context_label: string;
  opening_message: string;
  demo_badge: string;
  demo_title: string;
  steps: ReelWorkflowDemoStepProps[];
  approved_stat?: { label: string; value: string } | null;
  real_screen_data_url?: string | null;
  real_screen_size?: { width: number; height: number } | null;
  real_screen_scene_indices?: number[] | null;
  real_screen_by_scene?: Record<string, { data_url: string; width: number; height: number; label?: string }> | null;
  avoid_illustrated_demo?: boolean;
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
  sceneMedia?: Array<{ kind: 'video' | 'photo'; src: string; scene_index?: number }>;
  workflowDemo?: ReelWorkflowDemoProps;
  creativeFinish?: CreativeFinish;
  sceneDirectives?: ReelSceneDirectiveProps[];
  motionCues?: TimedMotionCue[];
  focusHighlights?: SceneFocusHighlight[];
  reelStyle?:
    | 'editorial_clean_reel'
    | 'executive_focus_reel'
    | 'glass_cards_reel'
    | 'cinema_kpi_reel'
    | 'executive_tablet_reel';
  logoPosition?: LogoPosition;
  logoScale?: number;
  timings: NarrationTimings;
}
