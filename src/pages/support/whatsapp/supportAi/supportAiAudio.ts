// Web Audio API dispatch alert chime for "Requiere Técnico" escalations.
// Distinct dual-tone alert (clear and unmistakable like a dispatch signal,
// smooth amplitude envelope so it never clips speakers, zero external audio assets).

let sharedAudioCtx: AudioContext | null = null;

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const Ctx = (window as any).AudioContext || (window as any).webkitAudioContext;
  if (!Ctx) return null;
  if (!sharedAudioCtx) {
    sharedAudioCtx = new Ctx();
  }
  return sharedAudioCtx;
}

export function unlockSupportAlarmAudio(): void {
  try {
    const ctx = getAudioContext();
    if (ctx && ctx.state === 'suspended') {
      void ctx.resume();
    }
  } catch {
    // ignore autoplay restriction until next user interaction
  }
}

/**
 * Plays a crisp, unmistakable 2-cycle high-low dispatch alarm chime (~1.15 seconds).
 * Returns true if audio played or resumed cleanly.
 */
export async function playSupportDispatchAlarm(): Promise<boolean> {
  try {
    const ctx = getAudioContext();
    if (!ctx) return false;
    if (ctx.state === 'suspended') {
      await ctx.resume().catch(() => {});
    }
    if (ctx.state !== 'running') return false;

    const now = ctx.currentTime + 0.02;
    // Two clean alternating dispatch sweeps (hi-lo, hi-lo)
    const tones: Array<{ freq: number; start: number; dur: number; peak: number }> = [
      { freq: 920, start: 0.0, dur: 0.21, peak: 0.22 },
      { freq: 690, start: 0.23, dur: 0.21, peak: 0.20 },
      { freq: 920, start: 0.50, dur: 0.21, peak: 0.22 },
      { freq: 690, start: 0.73, dur: 0.26, peak: 0.20 },
    ];

    for (const t of tones) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(t.freq, now + t.start);

      gain.gain.setValueAtTime(0.0001, now + t.start);
      gain.gain.exponentialRampToValueAtTime(t.peak, now + t.start + 0.02);
      gain.gain.setValueAtTime(t.peak, now + t.start + t.dur - 0.04);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + t.start + t.dur);

      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + t.start);
      osc.stop(now + t.start + t.dur + 0.02);
    }
    return true;
  } catch {
    return false;
  }
}
