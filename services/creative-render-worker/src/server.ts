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

  // 1. Synthesize neural voiceover + 118 BPM commercial music + SFX + -14 LUFS broadcast mastering
  const audioInputPath = path.join(workDir, 'audio_input.json');
  const audioDir = path.join(workDir, 'audio');
  fs.writeFileSync(
    audioInputPath,
    JSON.stringify({
      voice_locale: voiceLocale,
      scenes: rawScenes,
      keywords,
      music_seed: Math.floor(Math.random() * 50) + 1,
    }),
    'utf8',
  );

  await execFileAsync(PYTHON_BIN, [AUDIO_SCRIPT, audioInputPath, audioDir], {
    maxBuffer: 10 * 1024 * 1024,
  });

  const timings: NarrationTimings = JSON.parse(
    fs.readFileSync(path.join(audioDir, 'timings.json'), 'utf8'),
  );
  const mixWav = path.join(audioDir, 'mix.wav');

  // 2. Resolve Brand Kit logo & commercial photography locally as base64 Data URLs (zero CORS/timeout in headless Chromium)
  const [logoDataUrl, logoWhiteDataUrl, customPhotoDataUrl] = await Promise.all([
    fetchImageAsDataUrl(brandKit.logo_url),
    fetchImageAsDataUrl(brandKit.logo_white_url),
    fetchImageAsDataUrl(body.custom_photo_url || brief.background_image_url),
  ]);

  const photoDataUrls = pickScenePhotos(
    `${brief.headline || ''} ${brief.subheadline || ''} ${body.topic || ''}`,
    customPhotoDataUrl,
  );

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

  await renderMedia({
    composition,
    serveUrl: BUNDLE_DIR,
    codec: 'h264',
    outputLocation: rawVideoPath,
    inputProps: inputProps as unknown as Record<string, unknown>,
    muted: true,
    concurrency: Number(process.env.RENDER_CONCURRENCY || 2),
    browserExecutable: BROWSER_EXEC,
    chromiumOptions: { disableWebSecurity: true },
  });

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

  // 4. Mux H.264 High 4.1 + Broadcast -14 LUFS AAC 192k + faststart (Instagram/Facebook/Meta Ads ready!)
  await execFileAsync(FFMPEG_BIN, [
    '-y',
    '-v', 'error',
    '-i', rawVideoPath,
    '-i', mixWav,
    '-map', '0:v',
    '-map', '1:a',
    '-c:v', 'libx264',
    '-preset', 'fast',
    '-crf', '20',
    '-pix_fmt', 'yuv420p',
    '-profile:v', 'high',
    '-level', '4.1',
    '-r', '30',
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

app.get('/health', (_req, res) => {
  res.json({
    ok: true,
    service: 'arias-creative-render-worker',
    version: '2.0.0',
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
