export type ReelMusicMood = 'auto' | 'corporate_pop' | 'upbeat_acoustic' | 'warm_inspiring' | 'clean_piano';
export type ConcreteMusicMood = Exclude<ReelMusicMood, 'auto'>;
export type CommercialSfxId = 'none' | 'click' | 'notification' | 'transition' | 'confirm';
export type AudioPreviewMode = 'idle' | 'voice' | 'music' | 'mix' | 'sfx';

export interface SfxPreviewItem {
  id: CommercialSfxId;
  label: string;
  subtitle: string;
  url: string | null;
}

export const COMMERCIAL_SFX_LIBRARY: Record<CommercialSfxId, SfxPreviewItem> = {
  none: {
    id: 'none',
    label: 'Sin efecto',
    subtitle: 'Solo voz y música',
    url: null,
  },
  click: {
    id: 'click',
    label: 'Clic suave',
    subtitle: 'Entrada de calendario o selección UI',
    url: '/creative-audio/sfx_click.wav',
  },
  notification: {
    id: 'notification',
    label: 'Notificación',
    subtitle: 'Aparición de tarjetas o aviso',
    url: '/creative-audio/sfx_notification.wav',
  },
  transition: {
    id: 'transition',
    label: 'Transición',
    subtitle: 'Cambio limpio entre escenas',
    url: '/creative-audio/sfx_transition.wav',
  },
  confirm: {
    id: 'confirm',
    label: 'Confirmación',
    subtitle: 'Cierre comercial o botón CTA',
    url: '/creative-audio/sfx_confirm.wav',
  },
};

export interface MusicPreviewTrack {
  mood: ConcreteMusicMood;
  label: string;
  subtitle: string;
  url: string;
}

export const STUDIO_MUSIC_PREVIEW_TRACKS: Record<ConcreteMusicMood, MusicPreviewTrack> = {
  corporate_pop: {
    mood: 'corporate_pop',
    label: 'Pop Corporativo',
    subtitle: '118 BPM moderno',
    url: '/creative-audio/music_corporate_pop.mp3',
  },
  upbeat_acoustic: {
    mood: 'upbeat_acoustic',
    label: 'Acústico Comercial',
    subtitle: 'Cercano y positivo',
    url: '/creative-audio/music_upbeat_acoustic.mp3',
  },
  warm_inspiring: {
    mood: 'warm_inspiring',
    label: 'Inspirador',
    subtitle: 'Piano + cuerdas cálidas',
    url: '/creative-audio/music_warm_inspiring.mp3',
  },
  clean_piano: {
    mood: 'clean_piano',
    label: 'Piano Pro',
    subtitle: 'Limpio institucional',
    url: '/creative-audio/music_clean_piano.mp3',
  },
};

export function resolveMusicPreviewTrack(mood: ReelMusicMood, contextText = ''): MusicPreviewTrack {
  if (mood !== 'auto' && STUDIO_MUSIC_PREVIEW_TRACKS[mood]) {
    return STUDIO_MUSIC_PREVIEW_TRACKS[mood];
  }
  const hay = String(contextText || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');

  if (/\b(iglesia|iclesia|church|pastor|ministerio|comunidad|culto|diezmo|fe|familia)\b/.test(hay)) {
    return STUDIO_MUSIC_PREVIEW_TRACKS.warm_inspiring;
  }
  if (/\b(clinica|medico|doctor|dental|dentista|farmacia|salud|escuela|academia|educacion)\b/.test(hay)) {
    return STUDIO_MUSIC_PREVIEW_TRACKS.clean_piano;
  }
  if (/\b(tienda|restaurante|cafe|cafeteria|cocina|comida|boutique|panaderia)\b/.test(hay)) {
    return STUDIO_MUSIC_PREVIEW_TRACKS.upbeat_acoustic;
  }
  return STUDIO_MUSIC_PREVIEW_TRACKS.corporate_pop;
}

export function buildVoicePreviewCacheKey(
  voiceEngine: 'edge_tts' | 'elevenlabs',
  voiceId: string,
  voiceSpeed: number,
  voiceStyle?: string,
  sampleText?: string,
): string {
  const speedNorm = Number.isFinite(voiceSpeed) ? Number(voiceSpeed).toFixed(2) : '0.98';
  const stylePart = voiceStyle ? `:${String(voiceStyle).trim().toLowerCase()}` : '';
  const cleanSample = String(sampleText || '').replace(/\s+/g, ' ').trim().toLowerCase();
  const samplePart = cleanSample.length >= 6 ? `:${cleanSample.slice(0, 80)}` : '';
  return `${voiceEngine}:${String(voiceId || '').trim()}:${speedNorm}${stylePart}${samplePart}`;
}

export function clampMusicMixVolume(volume: number): number {
  const n = Number(volume);
  if (!Number.isFinite(n)) return 0.22;
  return Math.max(0.05, Math.min(0.55, Number(n.toFixed(2))));
}

export interface PreviewAudioElementLike {
  src: string;
  volume: number;
  currentTime: number;
  loop?: boolean;
  onended: (() => void) | null;
  onerror: (() => void) | null;
  play: () => Promise<void> | void;
  pause: () => void;
}

/**
 * Coordinates voice-only, music-only, and synced voice+music previews.
 * Guarantees strict mutual exclusion (starting any sample immediately pauses any prior audio),
 * in-memory voice URL caching (zero repeat API fetches or charges), and live volume control.
 */
export class ReelAudioPreviewController {
  private voiceAudio: PreviewAudioElementLike | null = null;
  private musicAudio: PreviewAudioElementLike | null = null;
  private stopTimer: ReturnType<typeof setTimeout> | null = null;
  private voiceCache = new Map<string, string>();
  private mode: AudioPreviewMode = 'idle';
  private mixVolume = 0.22;
  private createAudio: (src: string) => PreviewAudioElementLike;
  private onStateChange?: (mode: AudioPreviewMode) => void;

  constructor(opts?: {
    createAudio?: (src: string) => PreviewAudioElementLike;
    onStateChange?: (mode: AudioPreviewMode) => void;
  }) {
    this.createAudio =
      opts?.createAudio ||
      ((src: string) => new Audio(src) as unknown as PreviewAudioElementLike);
    this.onStateChange = opts?.onStateChange;
  }

  getMode(): AudioPreviewMode {
    return this.mode;
  }

  getCachedVoiceUrl(cacheKey: string): string | null {
    return this.voiceCache.get(cacheKey) || null;
  }

  setCachedVoiceUrl(cacheKey: string, url: string): void {
    if (cacheKey && url) this.voiceCache.set(cacheKey, url);
  }

  setMixVolume(volume: number): void {
    this.mixVolume = clampMusicMixVolume(volume);
    if (this.musicAudio && this.mode === 'mix') {
      this.musicAudio.volume = this.mixVolume;
    }
  }

  stopAll(): void {
    if (this.stopTimer) {
      clearTimeout(this.stopTimer);
      this.stopTimer = null;
    }
    if (this.voiceAudio) {
      try {
        this.voiceAudio.onended = null;
        this.voiceAudio.onerror = null;
        this.voiceAudio.pause();
        this.voiceAudio.currentTime = 0;
      } catch {}
      this.voiceAudio = null;
    }
    if (this.musicAudio) {
      try {
        this.musicAudio.onended = null;
        this.musicAudio.onerror = null;
        this.musicAudio.pause();
        this.musicAudio.currentTime = 0;
      } catch {}
      this.musicAudio = null;
    }
    if (this.mode !== 'idle') {
      this.mode = 'idle';
      this.onStateChange?.('idle');
    }
  }

  async playVoice(url: string): Promise<void> {
    this.stopAll();
    const audio = this.createAudio(url);
    audio.volume = 1;
    audio.onended = () => this.stopAll();
    audio.onerror = () => this.stopAll();
    this.voiceAudio = audio;
    this.mode = 'voice';
    this.onStateChange?.('voice');
    await audio.play();
  }

  async playMusic(url: string, maxDurationMs = 9000): Promise<void> {
    this.stopAll();
    const audio = this.createAudio(url);
    audio.volume = 0.65;
    audio.onended = () => this.stopAll();
    audio.onerror = () => this.stopAll();
    this.musicAudio = audio;
    this.mode = 'music';
    this.onStateChange?.('music');
    await audio.play();
    if (maxDurationMs > 0) {
      this.stopTimer = setTimeout(() => this.stopAll(), maxDurationMs);
    }
  }

  async playSfx(sfxId: CommercialSfxId, volume = 0.78): Promise<void> {
    this.stopAll();
    const entry = COMMERCIAL_SFX_LIBRARY[sfxId];
    if (!entry?.url) return;
    const audio = this.createAudio(entry.url);
    audio.volume = Math.max(0.05, Math.min(1, Number(volume) || 0.78));
    audio.onended = () => this.stopAll();
    audio.onerror = () => this.stopAll();
    this.voiceAudio = audio;
    this.mode = 'sfx';
    this.onStateChange?.('sfx');
    await audio.play();
  }

  async playMix(voiceUrl: string, musicUrl: string, volume?: number, maxDurationMs = 11000): Promise<void> {
    this.stopAll();
    if (typeof volume === 'number') {
      this.mixVolume = clampMusicMixVolume(volume);
    }
    const voice = this.createAudio(voiceUrl);
    const music = this.createAudio(musicUrl);
    voice.volume = 1;
    music.volume = this.mixVolume;
    music.loop = true;

    voice.onended = () => {
      // Leave a natural 0.7s musical tail after voice finishes, then stop cleanly
      if (this.stopTimer) clearTimeout(this.stopTimer);
      this.stopTimer = setTimeout(() => this.stopAll(), 700);
    };
    voice.onerror = () => this.stopAll();
    music.onerror = () => {
      // Keep voice playing if music fails
      this.musicAudio = null;
    };

    this.voiceAudio = voice;
    this.musicAudio = music;
    this.mode = 'mix';
    this.onStateChange?.('mix');

    await Promise.all([Promise.resolve(music.play()), Promise.resolve(voice.play())]);
    if (maxDurationMs > 0) {
      this.stopTimer = setTimeout(() => this.stopAll(), maxDurationMs);
    }
  }
}
