export interface ActiveSocialAccountLike {
  id?: string;
  platform: string;
  account_id: string | null;
  account_name: string | null;
  display_name?: string | null;
  is_default?: boolean;
  is_active?: boolean;
}

export interface TargetAccountRef {
  platform: string;
  account_id: string;
  account_name?: string | null;
}

export interface ImageCandidate {
  url: string | null;
  base64: string | null;
  fileName: string;
  mimeType: string;
}

export function normalizeBridgeText(raw: unknown): string {
  return String(raw ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

export async function sha256Hex(raw: string): Promise<string> {
  const bytes = new TextEncoder().encode(raw);
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export function generateSecureToken(prefix = 'arias_gpt_'): string {
  const bytes = new Uint8Array(24);
  crypto.getRandomValues(bytes);
  const hex = Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
  return `${prefix}${hex}`;
}

export function guessMimeFromName(name: string): string | null {
  const clean = String(name || '').split('?')[0].split('#')[0].toLowerCase();
  if (/\.(mp4|m4v)$/.test(clean)) return 'video/mp4';
  if (/\.mov$/.test(clean)) return 'video/quicktime';
  if (/\.webm$/.test(clean)) return 'video/webm';
  if (/\.jpe?g$/.test(clean)) return 'image/jpeg';
  if (/\.webp$/.test(clean)) return 'image/webp';
  if (/\.png$/.test(clean)) return 'image/png';
  return null;
}

export function extensionForMime(mime: string): string {
  const m = String(mime || '').toLowerCase();
  if (m.includes('quicktime')) return 'mov';
  if (m.includes('webm')) return 'webm';
  if (m.includes('mp4')) return 'mp4';
  if (m.includes('jpeg') || m.includes('jpg')) return 'jpg';
  if (m.includes('webp')) return 'webp';
  return 'png';
}

function fileNameFromUrl(url: string): string | null {
  try {
    const last = decodeURIComponent(new URL(url).pathname.split('/').pop() || '').trim();
    return /\.[a-z0-9]{2,5}$/i.test(last) ? last.slice(-120) : null;
  } catch {
    return null;
  }
}

/** Límites alineados con la interfaz web de Planning (socialPlanningService.uploadPlanningMedia). */
export const MEDIA_LIMITS = {
  maxImageBytes: 15 * 1024 * 1024,
  maxVideoBytes: 100 * 1024 * 1024,
  maxReelSeconds: 90,
};

export interface SniffedMedia {
  kind: 'image' | 'video' | 'unknown';
  mimeType: string | null;
  ext: string | null;
}

/** Detecta el tipo real del archivo por sus primeros bytes (no confía solo en el MIME declarado). */
export function sniffMediaBytes(bytes: Uint8Array): SniffedMedia {
  const b = bytes || new Uint8Array();
  const ascii = (start: number, len: number) =>
    b.length >= start + len ? String.fromCharCode(...b.subarray(start, start + len)) : '';
  if (b.length >= 8 && b[0] === 0x89 && ascii(1, 3) === 'PNG') {
    return { kind: 'image', mimeType: 'image/png', ext: 'png' };
  }
  if (b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) {
    return { kind: 'image', mimeType: 'image/jpeg', ext: 'jpg' };
  }
  if (ascii(0, 4) === 'RIFF' && ascii(8, 4) === 'WEBP') {
    return { kind: 'image', mimeType: 'image/webp', ext: 'webp' };
  }
  if (b.length >= 4 && b[0] === 0x1a && b[1] === 0x45 && b[2] === 0xdf && b[3] === 0xa3) {
    return { kind: 'video', mimeType: 'video/webm', ext: 'webm' };
  }
  if (ascii(4, 4) === 'ftyp') {
    const brand = ascii(8, 4);
    if (brand === 'qt  ') return { kind: 'video', mimeType: 'video/quicktime', ext: 'mov' };
    if (/^(heic|heix|mif1|msf1|avif)$/.test(brand)) return { kind: 'unknown', mimeType: null, ext: null };
    return { kind: 'video', mimeType: 'video/mp4', ext: 'mp4' };
  }
  if (['moov', 'mdat', 'wide', 'free'].includes(ascii(4, 4))) {
    return { kind: 'video', mimeType: 'video/quicktime', ext: 'mov' };
  }
  return { kind: 'unknown', mimeType: null, ext: null };
}

export interface VideoInfo {
  durationSec: number | null;
  width: number | null;
  height: number | null;
}

/** Lee duración (mvhd) y dimensiones de la pista de video (tkhd, con rotación) de un MP4/MOV. */
export function inspectMp4(bytes: Uint8Array): VideoInfo {
  const info: VideoInfo = { durationSec: null, width: null, height: null };
  if (!bytes || bytes.length < 16) return info;
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const type = (o: number) => String.fromCharCode(bytes[o], bytes[o + 1], bytes[o + 2], bytes[o + 3]);
  const readU64 = (o: number) => dv.getUint32(o) * 4294967296 + dv.getUint32(o + 4);

  const walk = (start: number, end: number, depth: number) => {
    let off = start;
    while (off + 8 <= end && depth < 8) {
      let size = dv.getUint32(off);
      const t = type(off + 4);
      let header = 8;
      if (size === 1) {
        if (off + 16 > end) return;
        size = readU64(off + 8);
        header = 16;
      } else if (size === 0) {
        size = end - off;
      }
      if (size < header || off + size > end) return;
      const body = off + header;
      if (t === 'moov' || t === 'trak') {
        walk(body, off + size, depth + 1);
      } else if (t === 'mvhd' && body + 32 <= end) {
        const version = bytes[body];
        const timescale = version === 1 ? dv.getUint32(body + 20) : dv.getUint32(body + 12);
        const duration = version === 1 ? readU64(body + 24) : dv.getUint32(body + 16);
        if (timescale > 0) info.durationSec = Math.round((duration / timescale) * 100) / 100;
      } else if (t === 'tkhd') {
        const version = bytes[body];
        const matrixOff = body + (version === 1 ? 52 : 40);
        const dimOff = matrixOff + 36;
        if (dimOff + 8 <= off + size) {
          const w = dv.getUint32(dimOff) / 65536;
          const h = dv.getUint32(dimOff + 4) / 65536;
          if (w > 0 && h > 0 && info.width === null) {
            const a = dv.getInt32(matrixOff);
            const bMat = dv.getInt32(matrixOff + 4);
            const rotated = a === 0 && Math.abs(bMat) === 65536;
            info.width = Math.round(rotated ? h : w);
            info.height = Math.round(rotated ? w : h);
          }
        }
      }
      off += size;
    }
  };
  try {
    walk(0, bytes.length, 0);
  } catch {
    // Archivo truncado o atípico: se devuelve lo que se pudo leer
  }
  return info;
}

export type PlanningContentType = 'image' | 'video' | 'reel';

/**
 * Decide el content_type de social_posts igual que la web:
 * video vertical (9:16) de hasta 90 s => 'reel'; otro video => 'video'; imagen => 'image'.
 */
export function resolvePlanningContentType(input: {
  kind: 'image' | 'video';
  video?: VideoInfo | null;
  requestedPostType?: string | null;
  requestedMediaType?: string | null;
}): { ok: true; contentType: PlanningContentType; warnings: string[] } | { ok: false; error: string } {
  const requestedPost = String(input.requestedPostType || '').toLowerCase().trim();
  const requestedMedia = String(input.requestedMediaType || '').toLowerCase().trim();
  const warnings: string[] = [];

  if (input.kind === 'image') {
    if (requestedMedia === 'video' || requestedPost === 'reel') {
      return {
        ok: false,
        error: 'Se pidió un video/Reel, pero el archivo recibido es una imagen. Envíe el MP4 en `video_file`.',
      };
    }
    return { ok: true, contentType: 'image', warnings };
  }

  if (requestedMedia === 'image') {
    return {
      ok: false,
      error: 'Se indicó media_type=image, pero el archivo recibido es un video. Use media_type=video.',
    };
  }

  const v = input.video || { durationSec: null, width: null, height: null };
  const known = v.width !== null && v.height !== null;
  const vertical = known ? (v.height as number) > (v.width as number) : null;
  const tooLong = v.durationSec !== null && v.durationSec > MEDIA_LIMITS.maxReelSeconds;

  if (requestedPost === 'reel') {
    if (tooLong) {
      return {
        ok: false,
        error: `El video dura ${v.durationSec} s y un Reel admite hasta ${MEDIA_LIMITS.maxReelSeconds} s.`,
      };
    }
    if (vertical === false) {
      return {
        ok: false,
        error: `El video es horizontal (${v.width}x${v.height}). Un Reel debe ser vertical 9:16, por ejemplo 1080x1920.`,
      };
    }
    if (!known || v.durationSec === null) {
      warnings.push('No se pudo leer la duración u orientación del video; se programa como Reel según lo solicitado.');
    }
    return { ok: true, contentType: 'reel', warnings };
  }

  if (requestedPost === 'feed' || requestedPost === 'video') {
    return { ok: true, contentType: 'video', warnings };
  }

  if (vertical === true && !tooLong) return { ok: true, contentType: 'reel', warnings };
  if (vertical === true && tooLong) {
    warnings.push(`El video vertical dura ${v.durationSec} s (> ${MEDIA_LIMITS.maxReelSeconds} s); se programa como video normal, no como Reel.`);
  }
  if (!known) warnings.push('No se pudo leer la orientación del video; se programa como video normal.');
  return { ok: true, contentType: 'video', warnings };
}

/** Formatea un ISO UTC en hora de El Salvador (UTC-06:00, sin horario de verano). */
export function formatElSalvadorTime(iso: string | null): string | null {
  if (!iso) return null;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  const local = new Date(d.getTime() - 6 * 3600 * 1000);
  return `${local.toISOString().slice(0, 19)}-06:00`;
}

export function extractImageCandidate(body: any): ImageCandidate {
  const fallback: ImageCandidate = {
    url: null,
    base64: null,
    fileName: `flyer-${Date.now()}.png`,
    mimeType: 'image/png',
  };
  if (!body || typeof body !== 'object') return fallback;

  const parseFileObject = (
    ref: any,
    defaultPrefix: string,
    defaultMime = 'image/png',
  ): ImageCandidate | null => {
    if (!ref) return null;
    if (typeof ref === 'string' && /^https?:\/\//i.test(ref)) {
      const mime = guessMimeFromName(ref) || defaultMime;
      return {
        url: ref.trim(),
        base64: null,
        fileName: fileNameFromUrl(ref) || `${defaultPrefix}-${Date.now()}.${extensionForMime(mime)}`,
        mimeType: mime,
      };
    }
    if (typeof ref === 'object') {
      const link = String(ref.download_url || ref.download_link || ref.url || '').trim();
      const declaredName = String(ref.file_name || ref.name || '').trim();
      const mime =
        String(ref.mime_type || '').trim() || guessMimeFromName(declaredName) || guessMimeFromName(link) || defaultMime;
      const ext = mime.includes('jpeg') || mime.includes('jpg')
        ? 'jpg'
        : mime.includes('webp')
        ? 'webp'
        : mime.includes('quicktime')
        ? 'mov'
        : mime.includes('mp4')
        ? 'mp4'
        : 'png';
      const name = String(ref.file_name || ref.name || `${defaultPrefix}-${Date.now()}.${ext}`).trim();
      if (/^https?:\/\//i.test(link)) {
        return {
          url: link,
          base64: null,
          fileName: name,
          mimeType: mime,
        };
      }
    }
    return null;
  };

  // 0. Official ChatGPT MCP _meta["openai/fileParams"] video object (`video_file`) for MP4/MOV Reels
  const fromVideoParam = parseFileObject(body.video_file, 'chatgpt-mcp-reel', 'video/mp4');
  if (fromVideoParam) return fromVideoParam;

  // 1. Official ChatGPT MCP _meta["openai/fileParams"] object (`image_file`)
  const fromFileParam = parseFileObject(body.image_file, 'chatgpt-mcp-flyer');
  if (fromFileParam) return fromFileParam;

  // 2. OpenAI Custom GPT Actions file reference array (`openaiFileIdRefs`)
  const fileRefs = Array.isArray(body.openaiFileIdRefs) ? body.openaiFileIdRefs : [];
  for (const ref of fileRefs) {
    const parsed = parseFileObject(ref, 'chatgpt-flyer');
    if (parsed) return parsed;
  }

  // 3. Direct URL fields (`video_url` first so a Reel is never mistaken for a flyer)
  const rawVideoUrl = String(body.video_url || '').trim();
  const rawUrl = /^https?:\/\//i.test(rawVideoUrl)
    ? rawVideoUrl
    : String(body.image_url || body.media_url || body.content_url || '').trim();
  if (/^https?:\/\//i.test(rawUrl)) {
    const mime = guessMimeFromName(rawUrl) || (rawUrl === rawVideoUrl ? 'video/mp4' : 'image/png');
    return {
      url: rawUrl,
      base64: null,
      fileName: fileNameFromUrl(rawUrl) || `${rawUrl === rawVideoUrl ? 'reel' : 'flyer'}-${Date.now()}.${extensionForMime(mime)}`,
      mimeType: mime,
    };
  }

  // 4. Base64 payload fallback (normalizes base64url + missing padding cleanly)
  const rawB64 = String(body.image_base64 || '').trim();
  if (rawB64) {
    const normalizeB64 = (s: string) => {
      const clean = s.replace(/\s+/g, '').replace(/-/g, '+').replace(/_/g, '/');
      const pad = clean.length % 4;
      return pad === 0 ? clean : clean + '='.repeat(4 - pad);
    };
    const dataUriMatch = rawB64.match(/^data:([^;]+);base64,(.+)$/s);
    if (dataUriMatch) {
      const mime = dataUriMatch[1].trim();
      const ext = mime.includes('jpeg') || mime.includes('jpg') ? 'jpg' : 'png';
      return {
        url: null,
        base64: normalizeB64(dataUriMatch[2]),
        fileName: `flyer-${Date.now()}.${ext}`,
        mimeType: mime,
      };
    }
    return {
      url: null,
      base64: normalizeB64(rawB64),
      fileName: `flyer-${Date.now()}.png`,
      mimeType: 'image/png',
    };
  }

  return fallback;
}

export function extractThumbnailCandidate(body: any): ImageCandidate {
  const empty: ImageCandidate = {
    url: null,
    base64: null,
    fileName: `thumb-${Date.now()}.jpg`,
    mimeType: 'image/jpeg',
  };
  if (!body || typeof body !== 'object') return empty;

  const fileObj = body.thumbnail_file || body.cover_file;
  if (fileObj && typeof fileObj === 'object') {
    const link = String(fileObj.download_url || fileObj.download_link || fileObj.url || '').trim();
    if (/^https?:\/\//i.test(link)) {
      const mime = String(fileObj.mime_type || 'image/jpeg').trim() || 'image/jpeg';
      const ext = mime.includes('png') ? 'png' : mime.includes('webp') ? 'webp' : 'jpg';
      return {
        url: link,
        base64: null,
        fileName: String(fileObj.file_name || fileObj.name || `thumb-${Date.now()}.${ext}`).trim(),
        mimeType: mime,
      };
    }
  }

  const rawUrl = String(body.thumbnail_url || body.cover_url || body.poster_url || '').trim();
  if (/^https?:\/\//i.test(rawUrl)) {
    const mime = /\.png(\?|$)/i.test(rawUrl)
      ? 'image/png'
      : /\.webp(\?|$)/i.test(rawUrl)
      ? 'image/webp'
      : 'image/jpeg';
    const ext = mime === 'image/png' ? 'png' : mime === 'image/webp' ? 'webp' : 'jpg';
    return {
      url: rawUrl,
      base64: null,
      fileName: `thumb-${Date.now()}.${ext}`,
      mimeType: mime,
    };
  }

  const rawB64 = String(body.thumbnail_base64 || body.cover_base64 || '').trim();
  if (rawB64) {
    const normalizeB64 = (s: string) => {
      const clean = s.replace(/\s+/g, '').replace(/-/g, '+').replace(/_/g, '/');
      const pad = clean.length % 4;
      return pad === 0 ? clean : clean + '='.repeat(4 - pad);
    };
    const dataUriMatch = rawB64.match(/^data:([^;]+);base64,(.+)$/s);
    if (dataUriMatch) {
      const mime = dataUriMatch[1].trim();
      const ext = mime.includes('png') ? 'png' : mime.includes('webp') ? 'webp' : 'jpg';
      return {
        url: null,
        base64: normalizeB64(dataUriMatch[2]),
        fileName: `thumb-${Date.now()}.${ext}`,
        mimeType: mime,
      };
    }
    return {
      url: null,
      base64: normalizeB64(rawB64),
      fileName: `thumb-${Date.now()}.jpg`,
      mimeType: 'image/jpeg',
    };
  }

  return empty;
}

export type SocialPostSource = 'claude' | 'chatgpt' | 'mcp' | 'api' | 'crm';

export function detectAiSource(opts: {
  explicitSource?: unknown;
  userAgent?: string | null;
  origin?: string | null;
  referer?: string | null;
  tokenLabel?: string | null;
  authKind?: 'bridge_token' | 'crm_jwt';
  isMcp?: boolean;
}): SocialPostSource {
  const classify = (raw: unknown): SocialPostSource | null => {
    const s = normalizeBridgeText(raw);
    if (!s) return null;
    if (s.includes('claude') || s.includes('anthropic')) return 'claude';
    if (s.includes('chatgpt') || s.includes('openai') || s.includes('gpt')) return 'chatgpt';
    if (s.includes('make') || s.includes('n8n') || s.includes('zapier') || s === 'api') return 'api';
    if (s.includes('mcp') || s.includes('cursor') || s.includes('gemini') || s.includes('copilot') || s.includes('agent')) {
      return 'mcp';
    }
    if (s === 'crm' || s === 'arias') return 'crm';
    return null;
  };

  const fromExplicit = classify(opts.explicitSource);
  if (fromExplicit) return fromExplicit;

  const fromHeaders = classify(`${opts.userAgent || ''} ${opts.origin || ''} ${opts.referer || ''}`);
  if (fromHeaders) return fromHeaders;

  const fromTokenLabel = classify(opts.tokenLabel);
  if (fromTokenLabel) return fromTokenLabel;

  if (opts.authKind === 'crm_jwt') return 'crm';
  return opts.isMcp ? 'mcp' : 'chatgpt';
}

export function normalizeTargetAccounts(
  input: {
    target_account_ids?: Array<string | TargetAccountRef>;
    page_names?: string[];
    platforms?: string[];
  },
  activeAccounts: ActiveSocialAccountLike[],
): TargetAccountRef[] {
  const valid = (activeAccounts || []).filter(
    (a) => a && a.is_active !== false && Boolean(a.account_id),
  );
  if (valid.length === 0) return [];

  const resolved: TargetAccountRef[] = [];
  const seen = new Set<string>();
  const pushAccount = (acc: ActiveSocialAccountLike) => {
    const plat = String(acc.platform || '').toLowerCase().trim();
    const id = String(acc.account_id || '').trim();
    if (!plat || !id) return;
    const key = `${plat}:${id}`;
    if (seen.has(key)) return;
    seen.add(key);
    resolved.push({
      platform: plat,
      account_id: id,
      account_name: acc.account_name || acc.display_name || null,
    });
  };

  // 1. Explicit target_account_ids (either account_id strings or { platform, account_id } objects)
  if (Array.isArray(input.target_account_ids) && input.target_account_ids.length > 0) {
    for (const item of input.target_account_ids) {
      if (typeof item === 'string') {
        const clean = item.trim();
        const match = valid.find((a) => String(a.account_id) === clean || String(a.id) === clean);
        if (match) pushAccount(match);
      } else if (item && typeof item === 'object') {
        const cleanId = String(item.account_id || '').trim();
        const cleanPlat = String(item.platform || '').toLowerCase().trim();
        const match = valid.find(
          (a) =>
            String(a.account_id) === cleanId &&
            (!cleanPlat || String(a.platform).toLowerCase() === cleanPlat),
        );
        if (match) pushAccount(match);
      }
    }
  }

  // 2. Human page_names matching (e.g., ["Jimmy Arias AI + Lean", "Arias Group"])
  if (Array.isArray(input.page_names) && input.page_names.length > 0) {
    for (const rawName of input.page_names) {
      const needle = normalizeBridgeText(rawName);
      if (!needle) continue;
      const requestedPlat =
        needle.includes('instagram') || needle.startsWith('@') ? 'instagram' : null;
      const cleanNeedle = needle.replace(/^@/, '').trim();
      const match =
        valid.find((a) => {
          if (requestedPlat && String(a.platform).toLowerCase() !== requestedPlat) return false;
          const n1 = normalizeBridgeText(a.account_name);
          const n2 = normalizeBridgeText(a.display_name);
          return n1 === cleanNeedle || n2 === cleanNeedle;
        }) ||
        valid.find((a) => {
          if (requestedPlat && String(a.platform).toLowerCase() !== requestedPlat) return false;
          const n1 = normalizeBridgeText(a.account_name);
          const n2 = normalizeBridgeText(a.display_name);
          return n1.includes(cleanNeedle) || n2.includes(cleanNeedle) || cleanNeedle.includes(n1);
        });
      if (match) pushAccount(match);
    }
  }

  // 3. Fallback to requested platforms defaults, or Facebook default / first active
  if (resolved.length === 0) {
    const plats =
      Array.isArray(input.platforms) && input.platforms.length > 0
        ? input.platforms.map((p) => String(p).toLowerCase().trim()).filter(Boolean)
        : ['facebook'];
    for (const plat of plats) {
      const candidates = valid.filter((a) => String(a.platform).toLowerCase() === plat);
      const chosen = candidates.find((a) => a.is_default) || candidates[0];
      if (chosen) pushAccount(chosen);
    }
  }

  return resolved;
}

export function validateScheduledIso(
  raw?: string | null,
  defaultOffset = '-06:00',
): { valid: boolean; iso: string | null; error?: string } {
  const s = String(raw || '').trim();
  if (!s) return { valid: true, iso: null };

  // Normalize "YYYY-MM-DD HH:MM" or ISO without timezone offset using company default (El Salvador -06:00)
  let candidate = s.replace(' ', 'T');
  if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(candidate)) {
    candidate = `${candidate}:00${defaultOffset}`;
  } else if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}$/.test(candidate)) {
    candidate = `${candidate}${defaultOffset}`;
  } else if (/^\d{4}-\d{2}-\d{2}$/.test(candidate)) {
    candidate = `${candidate}T09:00:00${defaultOffset}`;
  }

  const d = new Date(candidate);
  if (Number.isNaN(d.getTime())) {
    return {
      valid: false,
      iso: null,
      error: 'Fecha programada inválida. Usa formato ISO como 2026-11-24T10:00:00-06:00.',
    };
  }
  return { valid: true, iso: d.toISOString() };
}

export function buildChatGptOpenApiSchema(baseUrl: string): Record<string, any> {
  const cleanBase = String(baseUrl || '').replace(/\/+$/, '');
  return {
    openapi: '3.1.0',
    info: {
      title: 'Arias CRM Social Planning Bridge',
      version: '1.0.0',
      description:
        'Conecta ChatGPT Plus directamente con Arias CRM Planning: consulta páginas conectadas, memoria permanente de episodios y publica o programa flyers en Facebook e Instagram.',
    },
    servers: [{ url: cleanBase }],
    paths: {
      '/accounts': {
        get: {
          operationId: 'listConnectedSocialPages',
          summary: 'Lista las páginas de Facebook e Instagram conectadas a tu empresa en Arias CRM',
          responses: {
            '200': {
              description: 'Páginas activas de la empresa autenticada',
            },
          },
        },
      },
      '/memory': {
        get: {
          operationId: 'getContentMemory',
          summary:
            'Consulta los últimos 30 episodios, principios y publicaciones guardadas en la memoria permanente del CRM para evitar repetir temas',
          responses: {
            '200': {
              description: 'Historial editorial reciente en PostgreSQL',
            },
          },
        },
      },
      '/posts': {
        post: {
          operationId: 'createOrPublishSocialPost',
          summary:
            'Envía el flyer generado y su descripción al CRM para publicarlo ahora, programarlo en Planning o guardarlo en borrador',
          requestBody: {
            required: true,
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  required: ['caption', 'mode'],
                  properties: {
                    mode: {
                      type: 'string',
                      enum: ['publish_now', 'schedule', 'draft'],
                      description:
                        'Usa publish_now para publicar de inmediato, schedule para Planning en fecha/hora, o draft para borrador',
                    },
                    caption: {
                      type: 'string',
                      description: 'Texto completo de la publicación para Facebook/Instagram',
                    },
                    editorial_line: {
                      type: 'string',
                      description: 'Ejemplo: AI + LEAN™ o Motivación Empresarial',
                    },
                    episode_label: {
                      type: 'string',
                      description: 'Ejemplo: EPISODIO 15 o PRINCIPIO 11',
                    },
                    topic: {
                      type: 'string',
                      description: 'Título o tema principal del flyer',
                    },
                    scheduled_at: {
                      type: 'string',
                      description:
                        'Fecha y hora ISO con zona horaria (obligatorio si mode=schedule), ej. 2026-11-24T10:00:00-06:00',
                    },
                    page_names: {
                      type: 'array',
                      items: { type: 'string' },
                      description:
                        'Nombres exactos de páginas destino (ej. ["Jimmy Arias AI + Lean", "Arias Group"])',
                    },
                    platforms: {
                      type: 'array',
                      items: { type: 'string', enum: ['facebook', 'instagram', 'youtube'] },
                      description: 'Redes destino si no indicaste page_names',
                    },
                    youtube_title: {
                      type: 'string',
                      description: 'Título del video o Short si publicas en YouTube (máximo 100 caracteres)',
                    },
                    media_type: {
                      type: 'string',
                      enum: ['image', 'video'],
                      description: 'Opcional. Tipo de archivo; si se omite se detecta por el contenido real.',
                    },
                    post_type: {
                      type: 'string',
                      enum: ['feed', 'reel'],
                      description:
                        'Opcional. reel = Reel vertical 9:16 de hasta 90 s. Si se omite, un video vertical se programa como Reel.',
                    },
                    video_url: {
                      type: 'string',
                      description: 'URL HTTPS pública de un MP4/MOV ya alojado',
                    },
                    thumbnail_url: {
                      type: 'string',
                      description:
                        'URL HTTPS opcional de portada/miniatura (JPG/PNG) para Reels o Videos. Si se omite, Arias CRM genera la portada automáticamente.',
                    },
                    source: {
                      type: 'string',
                      description: 'Cliente IA origen opcional: claude, chatgpt, mcp, api.',
                    },
                    openaiFileIdRefs: {
                      type: 'array',
                      description:
                        'Incluye aquí la referencia del flyer PNG/JPG o del video MP4/MOV (Reel 9:16, hasta 90 s y 100 MB) subido en esta conversación.',
                      items: {
                        type: 'object',
                        properties: {
                          name: { type: 'string' },
                          id: { type: 'string' },
                          mime_type: { type: 'string' },
                          download_link: { type: 'string' },
                        },
                      },
                    },
                  },
                },
              },
            },
          },
          responses: {
            '200': {
              description: 'Post registrado en Arias CRM Planning y/o publicado en Meta',
            },
          },
        },
      },
      '/posts/{id}': {
        delete: {
          operationId: 'deletePlannedPost',
          summary: 'Mueve una publicación programada o borrador a Eliminados dentro de Planning',
          parameters: [
            {
              name: 'id',
              in: 'path',
              required: true,
              schema: { type: 'string' },
            },
          ],
          responses: {
            '200': { description: 'Post movido a Eliminados' },
          },
        },
      },
    },
  };
}

export function buildChatGptSystemInstructions(companyName = 'Arias Defense'): string {
  return [
    `Eres el Director Creativo y Estratega Editorial de ${companyName} conectado directamente a Arias CRM Planning.`,
    '',
    'FLUJO OBLIGATORIO EN CADA PUBLICACIÓN:',
    '1. Antes de proponer un tema o número de episodio, llama siempre a `getContentMemory` para revisar los últimos episodios y no repetir temas ni principios.',
    '2. Si necesitas saber qué páginas de Facebook/Instagram están disponibles, llama a `listConnectedSocialPages`.',
    '3. Diseña el flyer manteniendo fidelidad facial de las fotos maestras cargadas, tipografía legible en español y la línea editorial elegida (AI + LEAN™ o Motivación Empresarial).',
    '4. Redacta la descripción (caption) lista para Facebook/Instagram y pregunta SIEMPRE antes de enviar:',
    '   "¿Deseas que lo publique de una vez o lo pongo en Planning (dime día, hora y en qué página o páginas)?"',
    '5. Cuando el usuario confirme, llama a `create_or_publish_social_post` (o `createOrPublishSocialPost`) pasando el flyer generado en `image_file` (sin escribir base64 largo manualmente) o el video/Reel MP4 en `video_file` (con `post_type: "reel"`), junto con `caption`, `editorial_line`, `episode_label`, `topic`, `page_names`, `mode` (`publish_now` o `schedule` con `scheduled_at` ISO en hora local -06:00) y opcionalmente `thumbnail_url` para la portada (si se omite, Arias CRM genera la miniatura automáticamente).',
    '6. Después de llamar, confirma al usuario con los datos reales de la respuesta: post_id, file_name, media_type, post_type, plataformas, fecha programada (hora El Salvador), storage_status y schedule_status. Si hay error, muestra el mensaje exacto.',
  ].join('\n');
}

export async function verifyPkceS256(codeVerifier: string, expectedChallenge: string): Promise<boolean> {
  if (!codeVerifier || !expectedChallenge) return false;
  const data = new TextEncoder().encode(codeVerifier);
  const hashBuffer = await crypto.subtle.digest('SHA-256', data);
  const bytes = new Uint8Array(hashBuffer);
  let bin = '';
  for (let i = 0; i < bytes.length; i++) {
    bin += String.fromCharCode(bytes[i]);
  }
  const actualChallenge = btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  return actualChallenge === expectedChallenge;
}

export const MCP_TOOL_DEFINITIONS = [
  {
    name: 'list_connected_social_pages',
    description:
      'Lista las páginas de Facebook e Instagram conectadas y autorizadas para tu empresa en Arias CRM.',
    annotations: { readOnlyHint: true },
    inputSchema: {
      $schema: 'https://json-schema.org/draft/2020-12/schema',
      type: 'object',
      properties: {},
      additionalProperties: false,
    },
  },
  {
    name: 'get_content_memory',
    description:
      'Consulta los últimos 30 episodios, principios y publicaciones guardadas en la memoria permanente del CRM para evitar repetir temas o numeración.',
    annotations: { readOnlyHint: true },
    inputSchema: {
      $schema: 'https://json-schema.org/draft/2020-12/schema',
      type: 'object',
      properties: {},
      additionalProperties: false,
    },
  },
  {
    name: 'create_or_publish_social_post',
    description:
      'Envía un flyer (PNG/JPG en `image_file`) o un video/Reel (MP4/MOV en `video_file`, vertical 9:16, hasta 90 s y 100 MB) con su descripción a Arias CRM para publicarlo de inmediato (publish_now), programarlo en Planning (schedule con scheduled_at) o guardarlo en borrador (draft). Pregunta SIEMPRE antes al usuario si desea publicarlo de una vez o ponerlo en Planning.',
    _meta: {
      'openai/fileParams': ['image_file', 'video_file'],
    },
    inputSchema: {
      $schema: 'https://json-schema.org/draft/2020-12/schema',
      type: 'object',
      required: ['caption', 'mode'],
      properties: {
        image_file: {
          type: 'object',
          description:
            'Archivo de imagen o flyer recién generado o subido en el chat (ChatGPT inyecta file_id y download_url automáticamente). USAR SIEMPRE ESTE CAMPO para enviar flyers; no transcribas Base64 manualmente.',
          properties: {
            file_id: { type: 'string' },
            download_url: { type: 'string' },
            mime_type: { type: 'string' },
            file_name: { type: 'string' },
          },
          required: ['file_id', 'download_url'],
          additionalProperties: true,
        },
        video_file: {
          type: 'object',
          description:
            'Archivo de video MP4/MOV (Reel 9:16, hasta 90 s y 100 MB) subido en el chat. USAR SIEMPRE ESTE CAMPO para videos y Reels; ChatGPT inyecta file_id y download_url automáticamente. No uses image_file ni openaiFileIdRefs para videos.',
          properties: {
            file_id: { type: 'string' },
            download_url: { type: 'string' },
            mime_type: { type: 'string' },
            file_name: { type: 'string' },
          },
          required: ['file_id', 'download_url'],
          additionalProperties: true,
        },
        media_type: {
          type: 'string',
          enum: ['image', 'video'],
          description: 'Opcional. Tipo de archivo enviado; si se omite se detecta por el contenido real del archivo.',
        },
        post_type: {
          type: 'string',
          enum: ['feed', 'reel'],
          description:
            'Opcional. reel = Reel vertical (Facebook Reels, Instagram Reels, YouTube Shorts). Si se omite, un video vertical de hasta 90 s se programa como Reel automáticamente.',
        },
        video_url: {
          type: 'string',
          description: 'URL HTTPS pública de un MP4/MOV ya alojado (alternativa a video_file)',
        },
        thumbnail_url: {
          type: 'string',
          description:
            'URL HTTPS opcional de portada/miniatura (JPG/PNG) para videos o Reels. Es opcional: si no se envía, Arias CRM extrae y guarda la portada automáticamente.',
        },
        thumbnail_base64: {
          type: 'string',
          description: 'Portada opcional en Base64/Data URL JPG/PNG para Reels o Videos',
        },
        source: {
          type: 'string',
          description: 'Origen opcional del agente IA: claude, chatgpt, mcp, api',
        },
        mode: {
          type: 'string',
          enum: ['publish_now', 'schedule', 'draft'],
          description: 'publish_now = publicar ya, schedule = Planning con fecha/hora, draft = borrador',
        },
        caption: {
          type: 'string',
          description: 'Texto completo de la publicación para Facebook / Instagram / YouTube',
        },
        youtube_title: {
          type: 'string',
          description: 'Título obligatorio si el destino incluye YouTube (máx 100 caracteres)',
        },
        editorial_line: {
          type: 'string',
          description: 'Ejemplo: AI + LEAN™ o Motivación Empresarial',
        },
        episode_label: {
          type: 'string',
          description: 'Ejemplo: EPISODIO 15 o PRINCIPIO 11',
        },
        topic: {
          type: 'string',
          description: 'Título o tema principal del flyer',
        },
        scheduled_at: {
          type: 'string',
          description: 'Fecha/hora ISO en El Salvador -06:00 (obligatorio si mode=schedule), ej. 2026-11-24T10:00:00-06:00',
        },
        page_names: {
          type: 'array',
          items: { type: 'string' },
          description: 'Nombres de páginas o canales destino (ej. ["Arias Group", "Jimmy Arias AI + Lean", "Iclesia"])',
        },
        platforms: {
          type: 'array',
          items: { type: 'string', enum: ['facebook', 'instagram', 'youtube'] },
          description: 'Plataformas destino si no se especifican page_names',
        },
        image_url: {
          type: 'string',
          description: 'URL HTTPS de la imagen o flyer si aplica',
        },
        image_base64: {
          type: 'string',
          description: 'Contenido Base64 o Data URL PNG/JPG de la imagen si no se envía download_link',
        },
        openaiFileIdRefs: {
          type: 'array',
          description:
            'Solo para GPT Actions (no MCP). En el conector MCP usa image_file para imágenes y video_file para videos.',
          items: {
            type: 'object',
            properties: {
              name: { type: 'string' },
              id: { type: 'string' },
              mime_type: { type: 'string' },
              download_link: { type: 'string' },
            },
          },
        },
      },
    },
  },
  {
    name: 'update_post_thumbnail',
    description:
      'Cambia la portada (thumbnail) de un Reel o video que ya existe en Arias CRM Planning, igual que el botón «Subir portada». Solo actualiza la portada: conserva el MP4, la descripción, las páginas y la fecha/hora, y no duplica ni vuelve a publicar. Si la publicación ya salió en Facebook, la portada del video publicado solo se cambia cuando apply_to_published=true (Instagram no permite cambiar la portada de un Reel ya publicado).',
    _meta: {
      'openai/fileParams': ['thumbnail_file'],
    },
    inputSchema: {
      $schema: 'https://json-schema.org/draft/2020-12/schema',
      type: 'object',
      required: ['post_id'],
      properties: {
        post_id: {
          type: 'string',
          description: 'UUID de la publicación en Arias CRM Planning (lo devuelve create_or_publish_social_post o get_content_memory)',
        },
        thumbnail_file: {
          type: 'object',
          description: 'Imagen PNG o JPG de la portada (máx. 10 MB, idealmente 1080x1920). ChatGPT inyecta file_id y download_url automáticamente.',
          properties: {
            file_id: { type: 'string' },
            download_url: { type: 'string' },
            mime_type: { type: 'string' },
            file_name: { type: 'string' },
          },
          required: ['file_id', 'download_url'],
          additionalProperties: true,
        },
        thumbnail_url: {
          type: 'string',
          description: 'URL HTTPS pública de la portada PNG/JPG (alternativa a thumbnail_file)',
        },
        apply_to_published: {
          type: 'boolean',
          description:
            'Solo para publicaciones ya publicadas: true = cambiar también la portada del video ya publicado en Facebook (sin republicar). Por defecto false (solo se actualiza en el CRM).',
        },
      },
    },
  },
  {
    name: 'delete_planned_post',
    description: 'Mueve una publicación programada o borrador a Eliminados dentro de Planning (recuperable).',
    inputSchema: {
      $schema: 'https://json-schema.org/draft/2020-12/schema',
      type: 'object',
      required: ['post_id'],
      properties: {
        post_id: {
          type: 'string',
          description: 'UUID de la publicación en Arias CRM Planning',
        },
      },
    },
  },
];

export function buildOAuthProtectedResourceMetadata(origin = 'https://www.ariascrm.com') {
  const cleanOrigin = origin.replace(/\/+$/, '');
  return {
    resource: `${cleanOrigin}/mcp`,
    authorization_servers: [cleanOrigin],
    scopes_supported: ['social:read', 'social:write'],
    bearer_methods_supported: ['header'],
  };
}

export function buildOAuthAuthorizationServerMetadata(origin = 'https://www.ariascrm.com') {
  const cleanOrigin = origin.replace(/\/+$/, '');
  return {
    issuer: cleanOrigin,
    authorization_endpoint: `${cleanOrigin}/oauth/chatgpt-authorize`,
    token_endpoint: `${cleanOrigin}/oauth/token`,
    registration_endpoint: `${cleanOrigin}/oauth/register`,
    response_types_supported: ['code'],
    grant_types_supported: ['authorization_code'],
    token_endpoint_auth_methods_supported: ['none', 'client_secret_post', 'client_secret_basic'],
    code_challenge_methods_supported: ['S256'],
    scopes_supported: ['social:read', 'social:write'],
  };
}

/** Alias con nombre neutro: extrae imagen o video de cualquiera de los campos soportados. */
export const extractMediaCandidate = extractImageCandidate;
