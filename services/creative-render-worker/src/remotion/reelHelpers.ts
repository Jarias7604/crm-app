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
  explicitMedia: Array<{ kind: 'video' | 'photo'; src: string }>;
  videos: string[];
  photos: string[];
  outroStartFrame: number;
  fps: number;
  cutTimesS?: number[];
}): Array<{ from: number; to: number; video: string | null; photo: string; zoomIn: boolean }> {
  const { explicitMedia, videos, photos, outroStartFrame, fps, cutTimesS } = params;
  const mediaPool: Array<{ video: string | null; photo: string }> =
    explicitMedia.length > 0
      ? explicitMedia.map((m, idx) => ({
          video: m.kind === 'video' ? m.src : null,
          photo: m.kind === 'photo' ? m.src : photos[idx % Math.max(1, photos.length)] || '',
        }))
      : videos.length > 0
        ? videos.map((v, idx) => ({ video: v, photo: photos[idx % Math.max(1, photos.length)] || '' }))
        : [{ video: null, photo: photos[0] || '' }];

  const totalBodyFrames = Math.max(Math.round(fps * 3), outroStartFrame + 6);
  const minShotFrames = Math.round(fps * 1.9);
  const idealShotFrames = Math.round(fps * 2.5);

  const validCuts = Array.isArray(cutTimesS)
    ? cutTimesS
        .map((s) => Math.round(Number(s) * fps))
        .filter((f) => Number.isFinite(f) && f >= minShotFrames && f <= totalBodyFrames - minShotFrames)
        .sort((a, b) => a - b)
    : [];

  const boundaries: number[] = [0];
  if (validCuts.length >= 2) {
    for (const c of validCuts) {
      if (c - boundaries[boundaries.length - 1] >= minShotFrames) {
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
    };
  });
}
