import type { CreativeFinish, WordTiming } from './types';

function normWord(s: string): string {
  return String(s || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]/g, '');
}

const KARAOKE_WEAK_WORDS = new Set([
  'el', 'la', 'los', 'las', 'de', 'del', 'y', 'a', 'en', 'un', 'una', 'su', 'sus', 'tu', 'tus',
  'que', 'con', 'se', 'lo', 'no', 'es', 'por', 'para', 'si', 'cada', 'al', 'o', 'sin', 'e', 'ni',
  'the', 'of', 'to', 'in', 'a', 'an', 'and', 'for', 'with', 'on', 'at', 'or',
]);

export function resolvePunchZoomAmount(finish?: CreativeFinish | string): number {
  const f = String(finish || 'dinamico_comercial').toLowerCase();
  if (f === 'sobrio') return 0.025;
  if (f === 'limpio') return 0.042;
  return 0.075;
}

/**
 * Cap active karaoke word scale by word length so wide fonts (e.g. Montserrat) NEVER
 * expand horizontally across columnGap and visually collide with neighboring words.
 */
export function computeSafeKaraokeWordScale(
  wordText: string,
  isKw: boolean,
  isCurrent: boolean,
  kwSpring = 1,
): number {
  const len = String(wordText || '').trim().length;
  const maxBoost = len >= 10 ? 0.035 : len >= 7 ? 0.055 : 0.085;
  if (isKw) {
    return Number((1.0 + maxBoost * (1 - Math.abs(kwSpring - 0.85))).toFixed(4));
  }
  if (isCurrent) {
    return Number((1.0 + Math.min(0.045, maxBoost * 0.75)).toFixed(4));
  }
  return 1;
}

export function chunkKaraokeWords(
  words: WordTiming[],
  maxChars = 26,
): Array<{ words: WordTiming[]; start: number; end: number }> {
  if (!Array.isArray(words) || words.length === 0) return [];
  const charLen = (ws: WordTiming[]) => ws.reduce((acc, w) => acc + String(w.text || '').length + 1, 0) - 1;

  const clauses: WordTiming[][] = [];
  let cur: WordTiming[] = [];
  words.forEach((w, i) => {
    cur.push(w);
    const next = words[i + 1];
    if (!next || next.s !== w.s || (/[,;:!?]$/.test(w.text) && charLen(cur) >= 10)) {
      clauses.push(cur);
      cur = [];
    }
  });

  const merged: WordTiming[][] = [];
  clauses.forEach((c) => {
    const last = merged[merged.length - 1];
    if (
      last &&
      last[0].s === c[0].s &&
      (charLen(last) < 11 || charLen(c) < 10) &&
      charLen(last) + charLen(c) + 1 <= maxChars
    ) {
      merged[merged.length - 1] = [...last, ...c];
    } else {
      merged.push(c);
    }
  });

  const out: Array<{ words: WordTiming[]; start: number; end: number }> = [];
  merged.forEach((c) => {
    const parts = Math.max(1, Math.ceil(charLen(c) / (maxChars + 4)));
    const target = charLen(c) / parts;
    let acc: WordTiming[] = [];
    c.forEach((w, i) => {
      acc.push(w);
      const rest = c.length - i - 1;
      if (rest > 0 && charLen(acc) >= target - 2 && !KARAOKE_WEAK_WORDS.has(normWord(w.text))) {
        out.push({ words: acc, start: acc[0].start, end: acc[acc.length - 1].end });
        acc = [];
      }
    });
    if (acc.length > 0) {
      const prev = out[out.length - 1];
      if (
        prev &&
        charLen(acc) <= 10 &&
        prev.words[0].s === acc[0].s &&
        charLen(prev.words) + charLen(acc) + 1 <= maxChars + 8
      ) {
        prev.words.push(...acc);
        prev.end = acc[acc.length - 1].end;
      } else {
        out.push({ words: acc, start: acc[0].start, end: acc[acc.length - 1].end });
      }
    }
  });
  return out;
}

export function buildAgileShotSegments(params: {
  explicitMedia: Array<{ kind: 'video' | 'photo'; src: string; scene_index?: number }>;
  videos: string[];
  photos: string[];
  outroStartFrame: number;
  fps: number;
  cutTimesS?: number[];
  shotPlan?: Array<{ start_s: number; scene_index: number; sub: number }>;
}): Array<{ from: number; to: number; video: string | null; photo: string; zoomIn: boolean; focus: number; startFrom: number; sceneIndex: number }> {
  const { explicitMedia, videos, photos, outroStartFrame, fps, cutTimesS, shotPlan } = params;
  const mediaPool: Array<{ video: string | null; photo: string; sceneIndex: number | null }> =
    explicitMedia.length > 0
      ? explicitMedia.map((m, idx) => ({
          video: m.kind === 'video' ? m.src : null,
          photo: m.kind === 'photo' ? m.src : photos[idx % Math.max(1, photos.length)] || '',
          sceneIndex: Number.isFinite(Number(m.scene_index)) ? Number(m.scene_index) : null,
        }))
      : videos.length > 0
        ? videos.map((v, idx) => ({ video: v, photo: photos[idx % Math.max(1, photos.length)] || '', sceneIndex: null }))
        : [{ video: null, photo: photos[0] || '', sceneIndex: null }];

  const totalBodyFrames = Math.max(Math.round(fps * 3), outroStartFrame + 6);
  const minShotFrames = Math.round(fps * 1.2);

  // v4 PHRASE-LOCKED SHOTS: every cut happens exactly when the voice starts a new phrase, and the
  // shot shows the media resolved FOR THAT phrase (never the next/previous scene's clip).
  const plan = Array.isArray(shotPlan)
    ? shotPlan
        .map((p) => ({
          from: Math.max(0, Math.round(Number(p.start_s) * fps)),
          scene: Math.max(0, Math.floor(Number(p.scene_index) || 0)),
          sub: Math.max(0, Math.floor(Number(p.sub) || 0)),
        }))
        .filter((p) => Number.isFinite(p.from) && p.from < totalBodyFrames - minShotFrames)
        .sort((x, y) => x.from - y.from)
    : [];
  if (plan.length >= 1 && explicitMedia.length > 0) {
    const hasSceneTags = mediaPool.some((m) => m.sceneIndex !== null);
    const mediaForScene = (scene: number) => {
      if (hasSceneTags) {
        const exact = mediaPool.find((m) => m.sceneIndex === scene);
        if (exact) return exact;
        // No verified media for this phrase: hold the closest PREVIOUS phrase's shot (punch-in) instead of an unrelated clip.
        const prev = mediaPool
          .filter((m) => m.sceneIndex !== null && (m.sceneIndex as number) < scene)
          .sort((x, y) => (y.sceneIndex as number) - (x.sceneIndex as number))[0];
        return prev || mediaPool[0];
      }
      return mediaPool[Math.min(scene, mediaPool.length - 1)];
    };
    const kept: typeof plan = [];
    for (const p of plan) {
      if (kept.length === 0) {
        kept.push({ ...p, from: 0 });
        continue;
      }
      if (p.from - kept[kept.length - 1].from >= minShotFrames) kept.push(p);
    }
    let lastSceneStart = 0;
    return kept.map((p, idx) => {
      const nextF = idx + 1 < kept.length ? kept[idx + 1].from : totalBodyFrames;
      if (p.sub === 0) lastSceneStart = p.from;
      const m = mediaForScene(p.scene);
      const isNewScene = p.sub === 0;
      return {
        from: idx === 0 ? 0 : Math.max(0, p.from - (isNewScene ? 4 : 0)),
        to: idx + 1 < kept.length ? nextF + (kept[idx + 1].sub === 0 ? 4 : 0) : totalBodyFrames + 6,
        video: m.video,
        photo: m.photo,
        zoomIn: (p.scene + p.sub) % 2 === 0,
        focus: Math.min(2, p.sub),
        // Sub-shots continue the SAME clip where it was (no restart), just tighter on the focus zone.
        startFrom: isNewScene ? 0 : Math.max(0, p.from - lastSceneStart),
        sceneIndex: p.scene,
      };
    });
  }

  const idealShotFrames = Math.round(fps * 2.5);
  const legacyMinShotFrames = Math.round(fps * 1.9);
  const validCuts = Array.isArray(cutTimesS)
    ? cutTimesS
        .map((s) => Math.round(Number(s) * fps))
        .filter((f) => Number.isFinite(f) && f >= legacyMinShotFrames && f <= totalBodyFrames - legacyMinShotFrames)
        .sort((a, b) => a - b)
    : [];

  const boundaries: number[] = [0];
  if (validCuts.length >= 2) {
    for (const c of validCuts) {
      if (c - boundaries[boundaries.length - 1] >= legacyMinShotFrames) {
        boundaries.push(c);
      }
    }
    boundaries.push(totalBodyFrames);
  } else {
    const desiredCount = Math.max(
      1,
      Math.min(mediaPool.length, Math.max(2, Math.round(totalBodyFrames / idealShotFrames))),
    );
    const step = totalBodyFrames / desiredCount;
    for (let i = 1; i < desiredCount; i++) {
      boundaries.push(Math.round(i * step));
    }
    boundaries.push(totalBodyFrames);
  }

  return boundaries.slice(0, -1).map((fromF, idx) => {
    const nextF = boundaries[idx + 1];
    const picked = mediaPool[idx % mediaPool.length];
    return {
      from: idx === 0 ? 0 : Math.max(0, fromF - 4),
      to: idx + 1 < boundaries.length - 1 ? nextF + 4 : totalBodyFrames + 6,
      video: picked.video,
      photo: picked.photo,
      zoomIn: idx % 2 === 0,
      focus: 0,
      startFrom: 0,
      sceneIndex: picked.sceneIndex ?? idx,
    };
  });
}

/**
 * Clamp closing card duration strictly to <= 2.0 s (1.45 s .. 2.00 s, default 1.75 s)
 * so reels end crisply with logo + optional signature + exact CTA — never a 3-4 s dead outro.
 */
export function resolveClosingStartFrame(params: {
  durationInFrames: number;
  fps: number;
  endFromS?: number | null;
  totalDurationS?: number | null;
}): number {
  const { durationInFrames, fps, endFromS, totalDurationS } = params;
  const safeFps = Math.max(1, Number(fps) || 30);
  const minOutroFrames = Math.round(safeFps * 1.45);
  const maxOutroFrames = Math.round(safeFps * 2.0);
  const defaultOutroFrames = Math.round(safeFps * 1.75);

  const minAllowedStart = Math.max(Math.round(safeFps * 3), durationInFrames - maxOutroFrames);
  const maxAllowedStart = Math.max(minAllowedStart, durationInFrames - minOutroFrames);

  const requestedS =
    typeof endFromS === 'number' && Number.isFinite(endFromS) && endFromS > 0
      ? endFromS
      : typeof totalDurationS === 'number' && Number.isFinite(totalDurationS) && totalDurationS > 2
        ? totalDurationS - 1.75
        : (durationInFrames - defaultOutroFrames) / safeFps;

  const requestedFrame = Math.round(requestedS * safeFps);
  return Math.max(minAllowedStart, Math.min(maxAllowedStart, requestedFrame));
}

/**
 * Preserve EXACT user/Brand Kit CTA casing (NEVER force .toUpperCase() or chop mid-word!).
 */
export function formatExactCtaText(cta?: string | null, fallback?: string | null, maxLen = 64): string {
  const raw = String(cta || fallback || 'Solicite una demo')
    .replace(/\s+/g, ' ')
    .trim();
  if (raw.length <= maxLen) return raw;
  const slice = raw.slice(0, maxLen);
  const lastSpace = slice.lastIndexOf(' ');
  return (lastSpace >= Math.floor(maxLen * 0.55) ? slice.slice(0, lastSpace) : slice).trim();
}

/**
 * Cover NEVER renders a generic phone mockup unless the client uploaded a real product capture.
 */
export function shouldRenderCoverPhone(workflowDemo?: { real_screen_data_url?: string | null } | null): boolean {
  return Boolean(workflowDemo?.real_screen_data_url && String(workflowDemo.real_screen_data_url).trim().length > 0);
}

/**
 * Graphic signature appears ONLY when the selected Brand Kit has a configured signature image.
 */
export function shouldRenderClosingSignature(brand?: { signature_data_url?: string | null } | null): boolean {
  return Boolean(brand?.signature_data_url && String(brand.signature_data_url).trim().length > 0);
}

/**
 * Produce ONE clean single headline (1-2 balanced lines) for covers — zero competing/overlapping texts.
 */
export function resolveCoverSingleHeadline(params: {
  hookOverlay?: [string, string] | string[] | null;
  headline?: string | null;
  maxLen?: number;
}): { line1: string; line2: string } {
  const maxLen = params.maxLen ?? 62;
  const h0 = String(params.hookOverlay?.[0] || '').replace(/\s+/g, ' ').trim();
  const h1 = String(params.hookOverlay?.[1] || '').replace(/\s+/g, ' ').trim();
  const fallbackHead = String(params.headline || '').replace(/\s+/g, ' ').trim();

  if (h0 && h1 && `${h0} ${h1}`.length <= maxLen + 8) {
    return { line1: h0, line2: h1 };
  }
  const combined = (h0 ? (h1 ? `${h0} ${h1}` : h0) : fallbackHead).trim();
  if (!combined) return { line1: '', line2: '' };

  const words = combined.split(/\s+/).filter(Boolean);
  let trimmed = '';
  for (const w of words) {
    const next = trimmed ? `${trimmed} ${w}` : w;
    if (next.length > maxLen && trimmed.length >= 16) break;
    trimmed = next;
  }
  if (trimmed.length <= 24) return { line1: trimmed, line2: '' };
  const splitWords = trimmed.split(/\s+/);
  const half = Math.ceil(splitWords.length / 2);
  return {
    line1: splitWords.slice(0, half).join(' '),
    line2: splitWords.slice(half).join(' '),
  };
}
