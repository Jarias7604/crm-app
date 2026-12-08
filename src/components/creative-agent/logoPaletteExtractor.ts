/**
 * Pure, zero-dependency Brand Logo Palette Extractor.
 * Samples non-transparent pixels from an uploaded PNG/JPG/WebP logo, clusters dominant vibrant brand hues,
 * and synthesizes a harmonious institutional palette (Primary, Deep Secondary, Soft Accent) + selectable swatches.
 */

export interface ExtractedBrandPalette {
  primary: string;
  secondary: string;
  accent: string;
  surface: string;
  swatches: string[];
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function rgbToHex(r: number, g: number, b: number): string {
  const toH = (n: number) => clamp(Math.round(n), 0, 255).toString(16).padStart(2, '0').toUpperCase();
  return `#${toH(r)}${toH(g)}${toH(b)}`;
}

export function hexToRgb(hex: string): [number, number, number] {
  const clean = String(hex || '#0176D3').replace('#', '').trim();
  const full = clean.length === 3 ? clean.split('').map((c) => c + c).join('') : clean.padEnd(6, '0').slice(0, 6);
  const n = parseInt(full, 16);
  if (Number.isNaN(n)) return [1, 118, 211];
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function rgbToHsl(r: number, g: number, b: number): [number, number, number] {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const l = (max + min) / 2;
  if (max === min) return [0, 0, l];
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  let h = 0;
  if (max === rn) h = ((gn - bn) / d + (gn < bn ? 6 : 0)) / 6;
  else if (max === gn) h = ((bn - rn) / d + 2) / 6;
  else h = ((rn - gn) / d + 4) / 6;
  return [h * 360, s, l];
}

function hslToRgb(h: number, s: number, l: number): [number, number, number] {
  const hn = (((h % 360) + 360) % 360) / 360;
  if (s === 0) {
    const v = Math.round(l * 255);
    return [v, v, v];
  }
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
  const p = 2 * l - q;
  const hue2rgb = (t: number) => {
    let tn = t;
    if (tn < 0) tn += 1;
    if (tn > 1) tn -= 1;
    if (tn < 1 / 6) return p + (q - p) * 6 * tn;
    if (tn < 1 / 2) return q;
    if (tn < 2 / 3) return p + (q - p) * (2 / 3 - tn) * 6;
    return p;
  };
  return [
    Math.round(hue2rgb(hn + 1 / 3) * 255),
    Math.round(hue2rgb(hn) * 255),
    Math.round(hue2rgb(hn - 1 / 3) * 255),
  ];
}

export function deriveHarmonyFromPrimary(primaryHex: string, optionalDarkHex?: string | null): {
  primary: string;
  secondary: string;
  accent: string;
} {
  const [r, g, b] = hexToRgb(primaryHex);
  const [h, s, l] = rgbToHsl(r, g, b);

  // Ensure primary isn't washed out white or flat black
  const cleanPrimaryRgb =
    l > 0.72 || l < 0.14
      ? hslToRgb(h, clamp(s, 0.45, 0.88), clamp(l, 0.28, 0.52))
      : [r, g, b];
  const primary = rgbToHex(cleanPrimaryRgb[0], cleanPrimaryRgb[1], cleanPrimaryRgb[2]);

  let secondary: string;
  if (optionalDarkHex) {
    const [dr, dg, db] = hexToRgb(optionalDarkHex);
    const [, , dl] = rgbToHsl(dr, dg, db);
    if (dl <= 0.30) {
      secondary = rgbToHex(dr, dg, db);
    } else {
      const darkRgb = hslToRgb(h, clamp(s * 0.75, 0.25, 0.72), 0.11);
      secondary = rgbToHex(darkRgb[0], darkRgb[1], darkRgb[2]);
    }
  } else {
    const darkRgb = hslToRgb(h, clamp(s * 0.75, 0.25, 0.72), 0.11);
    secondary = rgbToHex(darkRgb[0], darkRgb[1], darkRgb[2]);
  }

  const softRgb = hslToRgb(h, clamp(s * 0.75, 0.25, 0.85), 0.96);
  const accent = rgbToHex(softRgb[0], softRgb[1], softRgb[2]);

  return { primary, secondary, accent };
}

function rgbDist(a: [number, number, number], b: [number, number, number]): number {
  const dr = a[0] - b[0];
  const dg = a[1] - b[1];
  const db = a[2] - b[2];
  return Math.sqrt(dr * dr + dg * dg + db * db);
}

/**
 * Pure pixel-buffer palette extractor (runs in Node unit tests AND Browser Canvas).
 */
export function extractPaletteFromRgbaPixels(data: Uint8ClampedArray): ExtractedBrandPalette {
  const buckets = new Map<
    string,
    { rSum: number; gSum: number; bSum: number; count: number; satSum: number; lumSum: number }
  >();

  for (let i = 0; i < data.length; i += 4) {
    const a = data[i + 3];
    if (a < 140) continue; // Ignore transparent background
    const r = data[i];
    const g = data[i + 1];
    const b = data[i + 2];
    const [, s, l] = rgbToHsl(r, g, b);

    // Ignore pure white / near-white paper backgrounds
    if (l > 0.92 && s < 0.25) continue;

    // 16-level quantization per channel
    const key = `${r >> 4},${g >> 4},${b >> 4}`;
    const existing = buckets.get(key);
    if (existing) {
      existing.rSum += r;
      existing.gSum += g;
      existing.bSum += b;
      existing.count += 1;
      existing.satSum += s;
      existing.lumSum += l;
    } else {
      buckets.set(key, { rSum: r, gSum: g, bSum: b, count: 1, satSum: s, lumSum: l });
    }
  }

  if (buckets.size === 0) {
    return {
      primary: '#0176D3',
      secondary: '#032D60',
      accent: '#EEF5FC',
      surface: '#FFFFFF',
      swatches: ['#0176D3', '#032D60'],
    };
  }

  const candidates = Array.from(buckets.values())
    .map((b) => {
      const rgb: [number, number, number] = [b.rSum / b.count, b.gSum / b.count, b.bSum / b.count];
      const sat = b.satSum / b.count;
      const lum = b.lumSum / b.count;
      // Strongly prefer saturated chromatic brand colors over neutral black/gray lettering
      const chromaBonus = sat >= 0.22 && lum >= 0.14 && lum <= 0.78 ? 1 + sat * 4.5 : 0.22;
      return {
        rgb,
        hex: rgbToHex(rgb[0], rgb[1], rgb[2]),
        sat,
        lum,
        count: b.count,
        score: b.count * chromaBonus,
      };
    })
    .sort((a, b) => b.score - a.score);

  // Deduplicate perceptually distinct swatches
  const distinct: typeof candidates = [];
  for (const c of candidates) {
    if (distinct.every((d) => rgbDist(d.rgb, c.rgb) >= 54)) {
      distinct.push(c);
      if (distinct.length >= 5) break;
    }
  }

  const primaryCandidate = distinct.find((c) => c.sat >= 0.22) || distinct[0];
  const darkCandidate = distinct.find(
    (c) => c.hex !== primaryCandidate.hex && c.lum <= 0.30 && rgbDist(c.rgb, primaryCandidate.rgb) >= 50,
  );

  const harmony = deriveHarmonyFromPrimary(primaryCandidate.hex, darkCandidate?.hex || null);
  const swatches = Array.from(new Set([harmony.primary, ...distinct.map((d) => d.hex)])).slice(0, 5);

  return {
    primary: harmony.primary,
    secondary: harmony.secondary,
    accent: harmony.accent,
    surface: '#FFFFFF',
    swatches,
  };
}

function extractFromImageElement(img: HTMLImageElement): ExtractedBrandPalette {
  const size = 96;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    return {
      primary: '#0176D3',
      secondary: '#032D60',
      accent: '#EEF5FC',
      surface: '#FFFFFF',
      swatches: ['#0176D3', '#032D60'],
    };
  }
  ctx.clearRect(0, 0, size, size);
  const scale = Math.min(size / Math.max(1, img.width), size / Math.max(1, img.height));
  const dw = img.width * scale;
  const dh = img.height * scale;
  ctx.drawImage(img, (size - dw) / 2, (size - dh) / 2, dw, dh);
  const imgData = ctx.getImageData(0, 0, size, size).data;
  return extractPaletteFromRgbaPixels(imgData);
}

export async function extractPaletteFromLogoFile(file: File): Promise<ExtractedBrandPalette> {
  const objUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('No se pudo leer la imagen del logo'));
      el.src = objUrl;
    });
    return extractFromImageElement(img);
  } finally {
    URL.revokeObjectURL(objUrl);
  }
}

export async function extractPaletteFromLogoUrl(url: string): Promise<ExtractedBrandPalette> {
  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    el.crossOrigin = 'anonymous';
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error('No se pudo cargar el logo para detectar colores'));
    el.src = url;
  });
  return extractFromImageElement(img);
}
