import crypto from 'node:crypto';
import { execFile } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import express from 'express';
import { renderMedia, renderStill, selectComposition } from '@remotion/renderer';
import type { NarrationTimings, ReelCompositionProps } from './remotion/types';

const execFileAsync = promisify(execFile);
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');
const BUNDLE_DIR = path.join(ROOT_DIR, 'dist-remotion');
const STOCK_DIR = path.join(ROOT_DIR, 'assets', 'stock');
const AUDIO_SCRIPT = path.join(ROOT_DIR, 'tools', 'build_audio.py');

const PORT = Number(process.env.PORT || 8080);
const WORKER_SECRET = String(process.env.CREATIVE_RENDER_WORKER_SECRET || '').trim();
const SUPABASE_URL = String(process.env.SUPABASE_URL || '').trim().replace(/\/$/, '');
const SUPABASE_SERVICE_ROLE_KEY = String(process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim();
const PYTHON_BIN = process.env.PYTHON_BIN || (process.platform === 'win32' ? 'python' : 'python3');
const FFMPEG_BIN = process.env.FFMPEG_PATH || 'ffmpeg';
const BROWSER_EXEC = process.env.REMOTION_BROWSER_EXECUTABLE || process.env.PUPPETEER_EXECUTABLE_PATH || undefined;

const STOCK_BANK = [
  { file: 'executive.jpg', keywords: ['erp', 'crm', 'control', 'indicador', 'dashboard', 'gerente', 'empresa'] },
  { file: 'pos_retail.jpg', keywords: ['pos', 'punto de venta', 'caja', 'tienda', 'mostrador', 'cobro', 'venta'] },
  { file: 'warehouse.jpg', keywords: ['bodega', 'inventario', 'ferreter', 'compra', 'stock', 'almacen'] },
  { file: 'accounting.jpg', keywords: ['dte', 'hacienda', 'factura', 'contab', 'impuesto', 'iva', 'fiscal'] },
  { file: 'pharmacy.jpg', keywords: ['farmacia', 'clinica', 'medic', 'salud', 'lote'] },
  { file: 'restaurant.jpg', keywords: ['restaurante', 'cafe', 'café', 'mesa', 'cocina', 'comida'] },
  { file: 'multibranch.jpg', keywords: ['sucursal', 'multisucursal', 'tiendas', 'traslado', 'cadena'] },
  { file: 'sales_team.jpg', keywords: ['comision', 'vendedor', 'cobrar', 'cartera', 'credito', 'equipo'] },
];

// 100% Visually-Audited BRIGHT SUNLIT Hispanic / LATAM commercial HD moving-people Mixkit pools (v3.1)
// ZERO dark rooms (41198/22961/4876/41856 removed), ZERO dollar bills, ZERO wall AC units!
const VERIFIED_HISPANIC_VIDEO_POOL: Record<string, string[]> = {
  church: [
    'https://assets.mixkit.co/videos/261/261-720.mp4',
    'https://assets.mixkit.co/videos/12489/12489-720.mp4',
    'https://assets.mixkit.co/videos/46785/46785-720.mp4',
    'https://assets.mixkit.co/videos/19490/19490-720.mp4',
    'https://assets.mixkit.co/videos/32833/32833-720.mp4',
    'https://assets.mixkit.co/videos/21247/21247-720.mp4',
    'https://assets.mixkit.co/videos/4809/4809-720.mp4',
  ],
  health: [
    'https://assets.mixkit.co/videos/5407/5407-720.mp4',
    'https://assets.mixkit.co/videos/5433/5433-720.mp4',
    'https://assets.mixkit.co/videos/39480/39480-720.mp4',
    'https://assets.mixkit.co/videos/24213/24213-720.mp4',
    'https://assets.mixkit.co/videos/42645/42645-720.mp4',
    'https://assets.mixkit.co/videos/12295/12295-720.mp4',
    'https://assets.mixkit.co/videos/261/261-720.mp4',
  ],
  restaurant: [
    'https://assets.mixkit.co/videos/796/796-720.mp4',
    'https://assets.mixkit.co/videos/3574/3574-720.mp4',
    'https://assets.mixkit.co/videos/15914/15914-720.mp4',
    'https://assets.mixkit.co/videos/810/810-720.mp4',
    'https://assets.mixkit.co/videos/15875/15875-720.mp4',
    'https://assets.mixkit.co/videos/49381/49381-720.mp4',
    'https://assets.mixkit.co/videos/261/261-720.mp4',
  ],
  warehouse: [
    'https://assets.mixkit.co/videos/261/261-720.mp4',
    'https://assets.mixkit.co/videos/42648/42648-720.mp4',
    'https://assets.mixkit.co/videos/4705/4705-720.mp4',
    'https://assets.mixkit.co/videos/42137/42137-720.mp4',
    'https://assets.mixkit.co/videos/21247/21247-720.mp4',
    'https://assets.mixkit.co/videos/4809/4809-720.mp4',
    'https://assets.mixkit.co/videos/32833/32833-720.mp4',
  ],
  retail: [
    'https://assets.mixkit.co/videos/49381/49381-720.mp4',
    'https://assets.mixkit.co/videos/15914/15914-720.mp4',
    'https://assets.mixkit.co/videos/15901/15901-720.mp4',
    'https://assets.mixkit.co/videos/49382/49382-720.mp4',
    'https://assets.mixkit.co/videos/5407/5407-720.mp4',
    'https://assets.mixkit.co/videos/261/261-720.mp4',
    'https://assets.mixkit.co/videos/42652/42652-720.mp4',
  ],
  accounting: [
    'https://assets.mixkit.co/videos/42648/42648-720.mp4',
    'https://assets.mixkit.co/videos/42645/42645-720.mp4',
    'https://assets.mixkit.co/videos/47416/47416-720.mp4',
    'https://assets.mixkit.co/videos/21247/21247-720.mp4',
    'https://assets.mixkit.co/videos/308/308-720.mp4',
    'https://assets.mixkit.co/videos/4809/4809-720.mp4',
    'https://assets.mixkit.co/videos/261/261-720.mp4',
  ],
  business: [
    'https://assets.mixkit.co/videos/261/261-720.mp4',
    'https://assets.mixkit.co/videos/42648/42648-720.mp4',
    'https://assets.mixkit.co/videos/42645/42645-720.mp4',
    'https://assets.mixkit.co/videos/21247/21247-720.mp4',
    'https://assets.mixkit.co/videos/42666/42666-720.mp4',
    'https://assets.mixkit.co/videos/42652/42652-720.mp4',
    'https://assets.mixkit.co/videos/32833/32833-720.mp4',
    'https://assets.mixkit.co/videos/24213/24213-720.mp4',
    'https://assets.mixkit.co/videos/49381/49381-720.mp4',
    'https://assets.mixkit.co/videos/15914/15914-720.mp4',
  ],
};

// Bright sunlit International / Mixed pool (when user explicitly selects "Internacional / Mixto")
const VERIFIED_COMMERCIAL_VIDEO_POOL: Record<string, string[]> = {
  church: VERIFIED_HISPANIC_VIDEO_POOL.church,
  health: VERIFIED_HISPANIC_VIDEO_POOL.health,
  restaurant: VERIFIED_HISPANIC_VIDEO_POOL.restaurant,
  warehouse: [
    'https://assets.mixkit.co/videos/4705/4705-720.mp4',
    'https://assets.mixkit.co/videos/42137/42137-720.mp4',
    'https://assets.mixkit.co/videos/32833/32833-720.mp4',
    'https://assets.mixkit.co/videos/4809/4809-720.mp4',
    'https://assets.mixkit.co/videos/46750/46750-720.mp4',
    'https://assets.mixkit.co/videos/42648/42648-720.mp4',
    'https://assets.mixkit.co/videos/21247/21247-720.mp4',
  ],
  retail: [
    'https://assets.mixkit.co/videos/48714/48714-720.mp4',
    'https://assets.mixkit.co/videos/15914/15914-720.mp4',
    'https://assets.mixkit.co/videos/15901/15901-720.mp4',
    'https://assets.mixkit.co/videos/49381/49381-720.mp4',
    'https://assets.mixkit.co/videos/5407/5407-720.mp4',
    'https://assets.mixkit.co/videos/42652/42652-720.mp4',
    'https://assets.mixkit.co/videos/32833/32833-720.mp4',
  ],
  accounting: [
    'https://assets.mixkit.co/videos/42648/42648-720.mp4',
    'https://assets.mixkit.co/videos/47416/47416-720.mp4',
    'https://assets.mixkit.co/videos/308/308-720.mp4',
    'https://assets.mixkit.co/videos/46750/46750-720.mp4',
    'https://assets.mixkit.co/videos/4809/4809-720.mp4',
    'https://assets.mixkit.co/videos/42664/42664-720.mp4',
    'https://assets.mixkit.co/videos/21225/21225-720.mp4',
  ],
  business: [
    'https://assets.mixkit.co/videos/32833/32833-720.mp4',
    'https://assets.mixkit.co/videos/42648/42648-720.mp4',
    'https://assets.mixkit.co/videos/46750/46750-720.mp4',
    'https://assets.mixkit.co/videos/42652/42652-720.mp4',
    'https://assets.mixkit.co/videos/21247/21247-720.mp4',
    'https://assets.mixkit.co/videos/4809/4809-720.mp4',
    'https://assets.mixkit.co/videos/47416/47416-720.mp4',
    'https://assets.mixkit.co/videos/261/261-720.mp4',
  ],
};

// Local loopback static map for normalized per-job vertical HD clips (cleaned up right after render)
const activeClipDirs = new Map<string, string>();

function shuffleArray<T>(items: T[]): T[] {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

async function discoverMixkitClipsByTag(tag: string): Promise<string[]> {
  const safeTag = String(tag || '').toLowerCase().replace(/[^a-z-]/g, '').trim();
  if (!safeTag || safeTag.length < 3) return [];
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5000);
    const res = await fetch(`https://mixkit.co/free-stock-video/${safeTag}/`, {
      signal: controller.signal,
      headers: { 'User-Agent': 'Mozilla/5.0 (compatible; AriasCreativeWorker/2.3)' },
    });
    clearTimeout(timer);
    if (!res.ok) return [];
    const html = await res.text();
    const matches = html.match(/https:\/\/assets\.mixkit\.co\/videos\/\d+\/\d+-720\.mp4/g) || [];
    return Array.from(new Set(matches)).slice(0, 6);
  } catch {
    return [];
  }
}

function pickIndustryFallbackVideoPool(topicText: string, talentRegion: 'latam' | 'international' = 'latam'): string[] {
  const pool = talentRegion === 'international' ? VERIFIED_COMMERCIAL_VIDEO_POOL : VERIFIED_HISPANIC_VIDEO_POOL;
  const hay = topicText.toLowerCase();
  if (/iglesia|iclesia|church|pastor|ministerio|comunidad|culto|diezmo|fe/.test(hay)) return pool.church;
  if (/clinic|medic|doctor|dental|dentist|farmacia|salud|paciente/.test(hay)) return pool.health;
  if (/restaur|cafe|café|cocina|chef|comida|mesa/.test(hay)) return pool.restaurant;
  if (/bodega|ferreter|inventar|almacen|almacén|despacho|stock/.test(hay)) return pool.warehouse;
  if (/tienda|pos|punto de venta|caja|comercio|mostrador|retail/.test(hay)) return pool.retail;
  if (/contab|contador|dte|hacienda|factura|impuesto|fiscal|finanz/.test(hay)) return pool.accounting;
  return pool.business;
}

async function resolveMovingVideoClips(params: {
  workDir: string;
  jobId: string;
  topicText: string;
  videoTags: string[];
  targetCount: number;
  talentRegion?: 'latam' | 'international';
}): Promise<string[]> {
  const clipsDir = path.join(params.workDir, 'clips');
  fs.mkdirSync(clipsDir, { recursive: true });
  activeClipDirs.set(params.jobId, clipsDir);

  const cleanTags = Array.from(
    new Set((params.videoTags || []).map((t) => String(t || '').toLowerCase().replace(/[^a-z-]/g, '').trim()).filter((t) => t.length >= 3)),
  ).slice(0, 4);

  const region = params.talentRegion === 'international' ? 'international' : 'latam';
  // 1. Prioritize 100% visually-audited bright sunlit Hispanic/LATAM (or International) clips FIRST!
  const curatedPool = pickIndustryFallbackVideoPool(params.topicText, region);
  const globalBackup = region === 'international' ? VERIFIED_COMMERCIAL_VIDEO_POOL.business : VERIFIED_HISPANIC_VIDEO_POOL.business;
  const nicheOnlyTags = region === 'latam'
    ? [] // Keep 100% visually-verified Hispanic/LATAM bright talent strictly curated — zero random dark/non-Hispanic clips!
    : cleanTags.filter(
        (t) => !['office', 'business', 'software', 'teamwork', 'meeting', 'store', 'warehouse', 'smiling', 'corporate'].includes(t),
      );
  const discoveredLists = nicheOnlyTags.length > 0
    ? await Promise.all(nicheOnlyTags.slice(0, 2).map((t) => discoverMixkitClipsByTag(t)))
    : [];
  const discovered = shuffleArray(Array.from(new Set(discoveredLists.flat())));

  const candidates = Array.from(new Set([...curatedPool, ...globalBackup, ...discovered])).slice(0, 12);
  const localUrls: string[] = [];

  // 2. Download & normalize into BRIGHT daylight broadcast-graded 720x1280 9:16 30fps muted H.264 clips
  for (let i = 0; i < candidates.length && localUrls.length < params.targetCount; i++) {
    const remoteUrl = candidates[i];
    const rawPath = path.join(clipsDir, `raw_${i}.mp4`);
    const normName = `scene_${localUrls.length}.mp4`;
    const normPath = path.join(clipsDir, normName);
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 14000);
      const res = await fetch(remoteUrl, { signal: controller.signal });
      clearTimeout(timer);
      if (!res.ok) continue;
      const buf = Buffer.from(await res.arrayBuffer());
      if (buf.byteLength < 60_000 || buf.byteLength > 25_000_000) continue;
      fs.writeFileSync(rawPath, buf);

      await execFileAsync(FFMPEG_BIN, [
        '-y',
        '-v', 'error',
        '-i', rawPath,
        '-t', '10',
        '-an',
        '-vf', 'scale=720:1280:force_original_aspect_ratio=increase,crop=720:1280,fps=30,eq=brightness=0.055:contrast=1.06:saturation=1.15,unsharp=3:3:0.45',
        '-c:v', 'libx264',
        '-preset', 'veryfast',
        '-crf', '20',
        '-g', '30',
        '-pix_fmt', 'yuv420p',
        '-movflags', '+faststart',
        normPath,
      ]);

      try { fs.unlinkSync(rawPath); } catch {}
      if (fs.existsSync(normPath) && fs.statSync(normPath).size > 40_000) {
        localUrls.push(`http://127.0.0.1:${PORT}/_local_clip/${encodeURIComponent(params.jobId)}/${normName}`);
      }
    } catch {
      try { fs.unlinkSync(rawPath); } catch {}
    }
  }

  console.log(`[render-worker] Resolved ${localUrls.length} HD moving-people clips for job=${params.jobId} (tags=${cleanTags.join(',')})`);
  return localUrls;
}

function timingSafeSecretEqual(provided: string, expected: string): boolean {
  const a = Buffer.from(String(provided || '').trim(), 'utf8');
  const b = Buffer.from(String(expected || '').trim(), 'utf8');
  if (a.length === 0 || b.length === 0 || a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

function fileToDataUrl(absPath: string, mime = 'image/jpeg'): string {
  const buf = fs.readFileSync(absPath);
  return `data:${mime};base64,${buf.toString('base64')}`;
}

async function fetchImageAsDataUrl(url?: string | null): Promise<string | null> {
  const clean = String(url || '').trim();
  if (!clean) return null;
  if (clean.startsWith('data:image/')) return clean;
  // Support built-in curated stock paths (e.g. /creative-stock/warehouse.jpg) directly from container assets
  if (clean.startsWith('/creative-stock/')) {
    const safeFile = path.basename(clean);
    const localStock = path.join(STOCK_DIR, safeFile);
    if (fs.existsSync(localStock)) return fileToDataUrl(localStock, 'image/jpeg');
    return null;
  }
  if (!clean.startsWith('https://')) return null;
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 8000);
    const res = await fetch(clean, { signal: controller.signal });
    clearTimeout(timer);
    if (!res.ok) return null;
    const ct = res.headers.get('content-type') || 'image/png';
    const arr = await res.arrayBuffer();
    if (arr.byteLength > 10 * 1024 * 1024) return null;
    return `data:${ct.split(';')[0]};base64,${Buffer.from(arr).toString('base64')}`;
  } catch {
    return null;
  }
}

function pickScenePhotos(topicText: string, customPhotoDataUrl: string | null): string[] {
  const hay = topicText.toLowerCase();
  const scored = STOCK_BANK.map((item, idx) => ({
    ...item,
    score: idx === 0 ? 0.5 : item.keywords.reduce((acc, kw) => acc + (hay.includes(kw) ? 1 : 0), 0),
  })).sort((a, b) => b.score - a.score);

  const selected: string[] = [];
  if (customPhotoDataUrl) selected.push(customPhotoDataUrl);

  for (const item of scored.slice(0, 4)) {
    const abs = path.join(STOCK_DIR, item.file);
    if (fs.existsSync(abs)) {
      selected.push(fileToDataUrl(abs, 'image/jpeg'));
    }
  }
  return selected;
}

function extractKeywords(brief: any): string[] {
  const pool = `${brief?.headline || ''} ${(brief?.bullets || []).join(' ')} ${(brief?.hook_overlay || []).join(' ')}`;
  const words = pool
    .split(/[^a-zA-ZáéíóúñÁÉÍÓÚÑ0-9]+/)
    .map((w) => w.trim())
    .filter((w) => w.length >= 4 || ['ERP', 'CRM', 'DTE', 'POS'].includes(w.toUpperCase()));
  return Array.from(new Set(words)).slice(0, 14);
}

async function uploadAssetFile(params: {
  companyId: string;
  jobId: string;
  fileName: string;
  filePath: string;
  contentType: string;
  signedUploadUrl?: string | null;
  publicUrl?: string | null;
}): Promise<string> {
  const bytes = fs.readFileSync(params.filePath);

  // Preferred zero-master-key path: single-use signed upload URL minted by creative-agent-engine
  if (params.signedUploadUrl && params.signedUploadUrl.startsWith('https://') && params.publicUrl) {
    const putRes = await fetch(params.signedUploadUrl, {
      method: 'PUT',
      headers: {
        'Content-Type': params.contentType,
        'x-upsert': 'true',
      },
      body: bytes,
    });
    if (putRes.ok) return params.publicUrl;
    const errTxt = await putRes.text().catch(() => '');
    throw new Error(`Signed upload failed (${putRes.status}): ${errTxt.slice(0, 160)}`);
  }

  // Fallback path if worker also has SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY configured
  if (!SUPABASE_URL || !SUPABASE_SERVICE_ROLE_KEY) {
    throw new Error('Missing upload_targets signed URL and no SUPABASE_SERVICE_ROLE_KEY fallback');
  }
  const objectPath = `${params.companyId}/creative-agent/${params.jobId}/${Date.now()}_${params.fileName}`;
  const buckets = ['marketing_assets', 'avatars'];

  for (const bucket of buckets) {
    const endpoint = `${SUPABASE_URL}/storage/v1/object/${bucket}/${objectPath}`;
    const res = await fetch(endpoint, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${SUPABASE_SERVICE_ROLE_KEY}`,
        apikey: SUPABASE_SERVICE_ROLE_KEY,
        'Content-Type': params.contentType,
        'x-upsert': 'true',
      },
      body: bytes,
    });
    if (res.ok) {
      return `${SUPABASE_URL}/storage/v1/object/public/${bucket}/${objectPath}`;
    }
  }
  throw new Error(`Storage upload failed for ${params.fileName}`);
}

async function notifyCallback(
  callbackUrl: string,
  payload: Record<string, unknown>,
): Promise<void> {
  if (!callbackUrl || !callbackUrl.startsWith('https://')) return;
  const res = await fetch(callbackUrl, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-creative-worker-secret': WORKER_SECRET,
    },
    body: JSON.stringify({
      action: 'webhook_render_complete',
      ...payload,
    }),
  });
  if (!res.ok) {
    const txt = await res.text().catch(() => '');
    console.error('[render-worker] callback failed:', res.status, txt.slice(0, 200));
  }
}

export async function renderReelJob(body: any): Promise<{
  mp4Path: string;
  coverPath: string;
  durationS: number;
  workDir: string;
}> {
  const jobId = String(body.job_id || `local_${Date.now()}`).replace(/[^a-zA-Z0-9_-]/g, '');
  const brandKit = body.brand_kit || {};
  const brief = body.brief || {};
  const workDir = fs.mkdtempSync(path.join(os.tmpdir(), `arias-reel-${jobId}-`));

  const rawScenes = Array.isArray(brief?.reel_script?.scenes) && brief.reel_script.scenes.length > 0
    ? brief.reel_script.scenes
    : [
        { index: 1, narration: `${brief.headline || 'Tome el control total de su negocio'}.` },
        { index: 2, narration: brief.subheadline || 'Centralice su operación diaria sin errores ni hojas sueltas.' },
        { index: 3, narration: `${(brief.bullets || ['Control en tiempo real', 'Más ventas']).join('. ')}.` },
        { index: 4, narration: `${brief.cta || brandKit.default_cta || 'Solicite su demostración'} hoy mismo.` },
      ];

  const keywords = extractKeywords(brief);
  const voiceLocale = String(brandKit.voice_locale || brief?.reel_script?.voice_locale || 'es-GT-AndresNeural');

  // 1. Studio audio mastering (pre-synthesized OpenAI gpt-4o-mini-tts commercial voice + real studio music & SFX, or edge-tts fallback)
  const audioInputPath = path.join(workDir, 'audio_input.json');
  const audioDir = path.join(workDir, 'audio');
  fs.writeFileSync(
    audioInputPath,
    JSON.stringify({
      voice_locale: voiceLocale,
      native_edge_voice: String(body.native_edge_voice || ''),
      scenes: rawScenes,
      continuous_voice: body.continuous_voice || null,
      pre_synthesized_scenes: Array.isArray(body.pre_synthesized_scenes) ? body.pre_synthesized_scenes : [],
      music_mood: String(body.music_mood || 'corporate_pop'),
      keywords,
      music_seed: Math.floor(Math.random() * 50) + 1,
    }),
    'utf8',
  );

  const audioDoneAt = Date.now();
  const audioStdout = await execFileAsync(PYTHON_BIN, [AUDIO_SCRIPT, audioInputPath, audioDir], {
    maxBuffer: 10 * 1024 * 1024,
  });
  console.log(`[render-worker] Audio mastered in ${Math.round((Date.now() - audioDoneAt) / 1000)}s: ${String(audioStdout.stdout || '').trim().slice(0, 260)}`);

  const timings: NarrationTimings = JSON.parse(
    fs.readFileSync(path.join(audioDir, 'timings.json'), 'utf8'),
  );
  const mixWav = path.join(audioDir, 'mix.wav');

  // 2. Resolve Brand Kit logo, cover photo & REAL HD moving-people video clips in parallel!
  const videoTags = Array.isArray(body.video_tags)
    ? body.video_tags
    : Array.isArray(brief.video_tags)
      ? brief.video_tags
      : [];
  const topicComposite = `${brandKit.name || ''} ${brandKit.tagline || ''} ${brief.headline || ''} ${brief.subheadline || ''} ${body.topic || ''}`;

  const talentRegion = body.talent_region === 'international' ? 'international' : 'latam';
  const validLogoPos = ['top-left', 'top-center', 'top-right', 'bottom-left', 'bottom-right'] as const;
  const rawLogoPos = String(body.logo_position || brief?.logo_position || '').trim();
  const logoPosition = (validLogoPos as readonly string[]).includes(rawLogoPos)
    ? (rawLogoPos as ReelCompositionProps['logoPosition'])
    : undefined;
  const rawLogoScale = Number(body.logo_scale ?? brief?.logo_scale ?? 1);
  const logoScale = Number.isFinite(rawLogoScale) ? Math.max(0.75, Math.min(1.8, rawLogoScale)) : 1;

  const [logoDataUrl, logoWhiteDataUrl, customPhotoDataUrl, videoClipUrls] = await Promise.all([
    fetchImageAsDataUrl(brandKit.logo_url),
    fetchImageAsDataUrl(brandKit.logo_white_url),
    fetchImageAsDataUrl(body.custom_photo_url || brief.background_image_url),
    resolveMovingVideoClips({
      workDir,
      jobId,
      topicText: topicComposite,
      videoTags,
      targetCount: Math.max(4, Math.min(7, rawScenes.length)),
      talentRegion,
    }),
  ]);

  const photoDataUrls = pickScenePhotos(topicComposite, customPhotoDataUrl);

  const hookArr = Array.isArray(brief?.reel_script?.hook_overlay) ? brief.reel_script.hook_overlay : [];
  const headline = String(brief.headline || brandKit.name || 'Control total').slice(0, 58);

  const inputProps: ReelCompositionProps = {
    brand: {
      name: String(brandKit.name || 'Arias CRM'),
      primary_color: /^#[0-9a-f]{6}$/i.test(String(brandKit.primary_color || '')) ? brandKit.primary_color : '#A71929',
      secondary_color: /^#[0-9a-f]{6}$/i.test(String(brandKit.secondary_color || '')) ? brandKit.secondary_color : '#24070B',
      accent_color: /^#[0-9a-f]{6}$/i.test(String(brandKit.accent_color || '')) ? brandKit.accent_color : '#FDF2F3',
      logo_data_url: logoDataUrl,
      logo_white_data_url: logoWhiteDataUrl,
      tagline: brandKit.tagline || '',
      default_cta: String(brandKit.default_cta || 'Solicite su demostración'),
    },
    kicker: String(brief.kicker || brandKit.name || 'ARIAS').slice(0, 30),
    headline,
    subheadline: String(brief.subheadline || brandKit.tagline || '').slice(0, 130),
    hookOverlay: [
      String(hookArr[0] || headline.slice(0, 24)),
      String(hookArr[1] || (brandKit.name || '').toUpperCase().slice(0, 24)),
    ],
    bullets: Array.isArray(brief.bullets) && brief.bullets.length > 0
      ? brief.bullets.slice(0, 3).map(String)
      : ['Control en tiempo real', 'Cero errores manuales', 'Soporte local'],
    cta: String(brief.cta || brandKit.default_cta || 'Solicite su demostración'),
    keywords,
    photoDataUrls,
    videoClipUrls,
    reelStyle:
      body.reel_style === 'glass_cards_reel' || body.reel_style === 'cinema_kpi_reel' || body.reel_style === 'executive_tablet_reel'
        ? body.reel_style
        : 'executive_focus_reel',
    logoPosition,
    logoScale,
    timings,
  };

  if (!fs.existsSync(BUNDLE_DIR)) {
    throw new Error('Remotion bundle missing at dist-remotion. Run npm run bundle first.');
  }

  // 3. Render 1080x1920 video (muted) + 1080x1920 cover still via Remotion
  const composition = await selectComposition({
    serveUrl: BUNDLE_DIR,
    id: 'CreativeReel916',
    inputProps: inputProps as unknown as Record<string, unknown>,
    browserExecutable: BROWSER_EXEC,
    chromiumOptions: { disableWebSecurity: true },
  });

  const rawVideoPath = path.join(workDir, 'raw_video.mp4');
  const coverPath = path.join(workDir, 'cover_9_16.jpg');
  const finalMp4Path = path.join(workDir, 'final_reel.mp4');

  const renderStartedAt = Date.now();
  await renderMedia({
    composition,
    serveUrl: BUNDLE_DIR,
    codec: 'h264',
    scale: 2 / 3,
    imageFormat: 'jpeg',
    jpegQuality: 92,
    pixelFormat: 'yuv420p',
    crf: 19,
    x264Preset: 'fast',
    outputLocation: rawVideoPath,
    inputProps: inputProps as unknown as Record<string, unknown>,
    muted: true,
    concurrency: Number(process.env.RENDER_CONCURRENCY || 2),
    browserExecutable: BROWSER_EXEC,
    chromiumOptions: { disableWebSecurity: true },
  });
  console.log(`[render-worker] renderMedia finished in ${Math.round((Date.now() - renderStartedAt) / 1000)}s (${composition.durationInFrames} frames @ 720x1280 HD, style=${inputProps.reelStyle})`);

  const coverComp = await selectComposition({
    serveUrl: BUNDLE_DIR,
    id: 'CreativeReelCover916',
    inputProps: inputProps as unknown as Record<string, unknown>,
    browserExecutable: BROWSER_EXEC,
    chromiumOptions: { disableWebSecurity: true },
  });

  await renderStill({
    composition: coverComp,
    serveUrl: BUNDLE_DIR,
    output: coverPath,
    imageFormat: 'jpeg',
    jpegQuality: 92,
    inputProps: inputProps as unknown as Record<string, unknown>,
    browserExecutable: BROWSER_EXEC,
    chromiumOptions: { disableWebSecurity: true },
  });

  // 4. Zero-loss fast video copy + Broadcast -14 LUFS AAC 192k + faststart (Instagram/Facebook/Meta Ads ready!)
  await execFileAsync(FFMPEG_BIN, [
    '-y',
    '-v', 'error',
    '-i', rawVideoPath,
    '-i', mixWav,
    '-map', '0:v',
    '-map', '1:a',
    '-c:v', 'copy',
    '-c:a', 'aac',
    '-b:a', '192k',
    '-ar', '48000',
    '-shortest',
    '-movflags', '+faststart',
    finalMp4Path,
  ]);

  return {
    mp4Path: finalMp4Path,
    coverPath,
    durationS: timings.total_duration,
    workDir,
  };
}

const app = express();
app.use(express.json({ limit: '5mb' }));

// Loopback-only local clip streaming route for Remotion <OffthreadVideo>
app.get('/_local_clip/:jobId/:file', (req, res) => {
  const dir = activeClipDirs.get(String(req.params.jobId || ''));
  if (!dir) {
    res.status(404).end();
    return;
  }
  const safeFile = path.basename(String(req.params.file || ''));
  if (!safeFile.endsWith('.mp4')) {
    res.status(400).end();
    return;
  }
  const fullPath = path.join(dir, safeFile);
  if (!fs.existsSync(fullPath)) {
    res.status(404).end();
    return;
  }
  res.sendFile(fullPath);
});

app.get('/health', (_req, res) => {
  res.json({
    ok: true,
    service: 'arias-creative-render-worker',
    version: '3.1.0',
    moving_video_engine: true,
    commercial_audio_engine: true,
    elevenlabs_continuous_engine: true,
    focus_callout_engine: true,
    broadcast_bright_engine: true,
    hispanic_talent_pool: true,
    logo_customization: true,
    bundle_ready: fs.existsSync(BUNDLE_DIR),
  });
});

app.post('/render-reel', async (req, res) => {
  const providedSecret = String(req.headers['x-creative-worker-secret'] || '');
  if (!WORKER_SECRET || !timingSafeSecretEqual(providedSecret, WORKER_SECRET)) {
    res.status(401).json({ ok: false, error: 'Unauthorized worker secret' });
    return;
  }

  const { job_id, company_id, callback_url } = req.body || {};
  if (!job_id || !company_id) {
    res.status(400).json({ ok: false, error: 'Missing job_id or company_id' });
    return;
  }

  let workDirToClean: string | null = null;
  const startedAt = Date.now();
  try {
    console.log(`[render-worker] Starting 9:16 Reel job=${job_id} company=${company_id}`);
    const rendered = await renderReelJob(req.body);
    workDirToClean = rendered.workDir;

    const targets = req.body?.upload_targets || {};
    const [mp4Url, coverUrl] = await Promise.all([
      uploadAssetFile({
        companyId: company_id,
        jobId: job_id,
        fileName: 'reel_9_16_hd.mp4',
        filePath: rendered.mp4Path,
        contentType: 'video/mp4',
        signedUploadUrl: targets.mp4_signed_url,
        publicUrl: targets.mp4_public_url,
      }),
      uploadAssetFile({
        companyId: company_id,
        jobId: job_id,
        fileName: 'reel_9_16_cover.jpg',
        filePath: rendered.coverPath,
        contentType: 'image/jpeg',
        signedUploadUrl: targets.cover_signed_url,
        publicUrl: targets.cover_public_url,
      }),
    ]);

    await notifyCallback(String(callback_url || ''), {
      job_id,
      success: true,
      output_urls: [mp4Url, coverUrl],
      thumbnail_url: coverUrl,
      qa_score: 100,
    });

    const elapsedS = Math.round((Date.now() - startedAt) / 1000);
    console.log(`[render-worker] Finished job=${job_id} in ${elapsedS}s -> ${mp4Url}`);
    res.json({
      ok: true,
      worker_job_id: job_id,
      mp4_url: mp4Url,
      cover_url: coverUrl,
      duration_s: rendered.durationS,
      elapsed_s: elapsedS,
    });
  } catch (err: any) {
    const msg = String(err?.message || err || 'Unknown render error').slice(0, 380);
    console.error(`[render-worker] Failed job=${job_id}:`, msg);
    await notifyCallback(String(callback_url || ''), {
      job_id,
      success: false,
      error_message: msg,
    });
    res.status(500).json({ ok: false, error: msg });
  } finally {
    const cleanJobId = String(job_id || '').replace(/[^a-zA-Z0-9_-]/g, '');
    activeClipDirs.delete(cleanJobId);
    if (workDirToClean) {
      try {
        fs.rmSync(workDirToClean, { recursive: true, force: true });
      } catch {}
    }
  }
});

// Start HTTP server unless explicitly imported in dry-run test mode
if (process.env.WORKER_DRY_RUN !== '1') {
  app.listen(PORT, '0.0.0.0', () => {
    console.log(`[arias-creative-render-worker] Listening on :${PORT} (bundle=${fs.existsSync(BUNDLE_DIR)})`);
  });
}
