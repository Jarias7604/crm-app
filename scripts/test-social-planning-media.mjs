// Pruebas de video/Reels del puente MCP de ChatGPT (arias-social-bridge).
// No llaman a Supabase ni a Meta: usan un Supabase en memoria y un servidor HTTP local
// que simula los enlaces temporales de descarga de ChatGPT. Nada se publica en redes.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import crypto from 'node:crypto';
import { pathToFileURL } from 'node:url';
import { createRequire } from 'node:module';

const require = createRequire(path.join(process.cwd(), 'package.json'));
const esbuild = require('esbuild');

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'crm-social-media-tests-'));
const BRIDGE_DIR = path.resolve('supabase/functions/arias-social-bridge');

// ── Fixtures MP4 mínimos (ftyp + moov/mvhd + trak/tkhd) ─────────────────────
function box(type, ...payloads) {
  const body = Buffer.concat(payloads);
  const head = Buffer.alloc(8);
  head.writeUInt32BE(body.length + 8, 0);
  head.write(type, 4, 'ascii');
  return Buffer.concat([head, body]);
}
function makeMp4({ width, height, seconds, rotate90 = false, brand = 'isom' }) {
  const ftyp = box('ftyp', Buffer.from(brand, 'ascii'), Buffer.alloc(4), Buffer.from('isommp42', 'ascii'));
  const mvhd = Buffer.alloc(100);
  mvhd.writeUInt32BE(1000, 12); // timescale
  mvhd.writeUInt32BE(Math.round(seconds * 1000), 16); // duration
  const tkhd = Buffer.alloc(84);
  const matrix = rotate90 ? [0, 65536, 0, -65536, 0, 0, 0, 0, 0x40000000] : [65536, 0, 0, 0, 65536, 0, 0, 0, 0x40000000];
  matrix.forEach((v, i) => tkhd.writeInt32BE(v, 40 + i * 4));
  tkhd.writeUInt32BE(width * 65536, 76);
  tkhd.writeUInt32BE(height * 65536, 80);
  const moov = box('moov', box('mvhd', mvhd), box('trak', box('tkhd', tkhd)));
  return Buffer.concat([ftyp, moov, box('mdat', crypto.randomBytes(2048))]);
}
const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), crypto.randomBytes(512)]);
const JPG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), crypto.randomBytes(512)]);

const FILES = {
  '/reel.mp4': { bytes: makeMp4({ width: 1080, height: 1920, seconds: 21.5 }), type: 'video/mp4' },
  '/reel-octet.bin': { bytes: makeMp4({ width: 1080, height: 1920, seconds: 30 }), type: 'application/octet-stream' },
  '/reel-png-mime.mp4': { bytes: makeMp4({ width: 720, height: 1280, seconds: 15 }), type: 'image/png' },
  '/rotated.mov': { bytes: makeMp4({ width: 1920, height: 1080, seconds: 20, rotate90: true, brand: 'qt  ' }), type: 'video/quicktime' },
  '/horizontal.mp4': { bytes: makeMp4({ width: 1920, height: 1080, seconds: 40 }), type: 'video/mp4' },
  '/long-vertical.mp4': { bytes: makeMp4({ width: 1080, height: 1920, seconds: 120 }), type: 'video/mp4' },
  '/flyer.png': { bytes: PNG, type: 'image/png' },
  '/flyer.jpg': { bytes: JPG, type: 'image/jpeg' },
  '/huge.mp4': { bytes: null, type: 'video/mp4', size: 101 * 1024 * 1024 },
};

let server;
let baseUrl;
let bundle;

// ── Supabase en memoria (solo lo que usa el puente) ─────────────────────────
function makeFakeSupabase(db) {
  class Query {
    constructor(table) {
      this.table = table;
      this.filters = [];
      this.op = 'select';
      this.payload = null;
      this.one = false;
      this.lim = null;
    }
    select() { return this; }
    eq(c, v) { this.filters.push((r) => r[c] === v); return this; }
    is(c, v) { this.filters.push((r) => (r[c] ?? null) === v); return this; }
    in(c, vs) { this.filters.push((r) => vs.includes(r[c])); return this; }
    neq(c, v) { this.filters.push((r) => r[c] !== v); return this; }
    lte(c, v) { this.filters.push((r) => r[c] <= v); return this; }
    order() { return this; }
    limit(n) { this.lim = n; return this; }
    insert(p) { this.op = 'insert'; this.payload = p; return this; }
    update(p) { this.op = 'update'; this.payload = p; return this; }
    maybeSingle() { this.one = true; return this; }
    single() { this.one = true; return this; }
    exec() {
      const rows = (db[this.table] ||= []);
      if (this.op === 'insert') {
        const row = { id: crypto.randomUUID(), created_at: new Date().toISOString(), deleted_at: null, ...this.payload };
        rows.push(row);
        return { data: this.one ? row : [row], error: null };
      }
      let matched = rows.filter((r) => this.filters.every((f) => f(r)));
      if (this.op === 'update') matched.forEach((r) => Object.assign(r, this.payload));
      if (this.lim) matched = matched.slice(0, this.lim);
      return { data: this.one ? matched[0] || null : matched, error: null };
    }
    then(res, rej) { return Promise.resolve(this.exec()).then(res, rej); }
  }
  return {
    from: (table) => new Query(table),
    storage: {
      from(bucket) {
        return {
          async upload(p, bytes, opts) {
            (db.__storage ||= []).push({ bucket, path: p, size: bytes.byteLength, contentType: opts.contentType });
            return { error: null };
          },
          getPublicUrl(p) {
            return { data: { publicUrl: `https://fake.supabase.co/storage/v1/object/public/${bucket}/${p}` } };
          },
        };
      },
    },
    auth: { async getUser() { return { data: { user: null }, error: { message: 'no jwt' } }; } },
  };
}

const COMPANY_A = 'company-a';
const COMPANY_B = 'company-b';
async function tokenRow(token, companyId, userId) {
  const hash = crypto.createHash('sha256').update(token).digest('hex');
  return { id: `tok-${companyId}`, company_id: companyId, user_id: userId, can_publish_directly: true, is_active: true, expires_at: null, token_hash: hash };
}

async function freshDb() {
  return {
    social_bridge_tokens: [
      await tokenRow('arias_gpt_testA', COMPANY_A, 'user-a'),
      await tokenRow('arias_gpt_testB', COMPANY_B, 'user-b'),
    ],
    profiles: [
      { id: 'user-a', email: 'a@example.com', full_name: 'Usuario A', company_id: COMPANY_A, is_active: true },
      { id: 'user-b', email: 'b@example.com', full_name: 'Usuario B', company_id: COMPANY_B, is_active: true },
    ],
    companies: [
      { id: COMPANY_A, name: 'Empresa A', features: { ai_content_studio_enabled: true } },
      { id: COMPANY_B, name: 'Empresa B', features: { ai_content_studio_enabled: true } },
    ],
    social_accounts: [
      { id: 'sa1', company_id: COMPANY_A, platform: 'facebook', account_id: 'fb-a', account_name: 'Jimmy Arias AI + Lean', is_default: true, is_active: true },
      { id: 'sa2', company_id: COMPANY_A, platform: 'instagram', account_id: 'ig-a', account_name: 'jimmyarias', is_default: true, is_active: true },
      { id: 'sa3', company_id: COMPANY_B, platform: 'facebook', account_id: 'fb-b', account_name: 'Otra Empresa', is_default: true, is_active: true },
    ],
    social_posts: [],
  };
}

async function callTool(db, args, token = 'arias_gpt_testA', toolName = 'create_or_publish_social_post') {
  globalThis.__fakeSupabase = makeFakeSupabase(db);
  const req = new Request('https://x.supabase.co/functions/v1/arias-social-bridge/mcp', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: toolName, arguments: args } }),
  });
  const res = await globalThis.__bridgeHandler(req);
  const rpc = await res.json();
  return { rpc, result: JSON.parse(rpc.result.content[0].text), isError: rpc.result.isError };
}

const baseArgs = () => ({
  caption: 'Prueba de Reel (no se publica)',
  mode: 'schedule',
  scheduled_at: '2026-12-10T10:00:00-06:00',
  page_names: ['Jimmy Arias AI + Lean'],
  editorial_line: 'AI + LEAN™',
  episode_label: 'PRUEBA',
  topic: 'Prueba técnica',
});

test.before(async () => {
  server = http.createServer((req, res) => {
    const f = FILES[req.url];
    if (!f) { res.writeHead(404); return res.end(); }
    if (f.bytes === null) {
      res.writeHead(200, { 'Content-Type': f.type, 'Content-Length': String(f.size) });
      return res.end();
    }
    res.writeHead(200, { 'Content-Type': f.type, 'Content-Length': String(f.bytes.length) });
    res.end(f.bytes);
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  baseUrl = `http://127.0.0.1:${server.address().port}`;

  // Empaqueta la Edge Function real sustituyendo solo las dependencias remotas de Deno.
  const stubs = {
    'https://deno.land/std@0.168.0/http/server.ts': 'export function serve(h){ globalThis.__bridgeHandler = h; }',
    'https://deno.land/std@0.168.0/encoding/base64.ts': 'export function decode(s){ return new Uint8Array(Buffer.from(s, "base64")); }',
    'https://esm.sh/@supabase/supabase-js@2.39.3': 'export function createClient(){ return globalThis.__fakeSupabase; }',
  };
  const outFile = path.join(tmpDir, 'bridge.mjs');
  await esbuild.build({
    entryPoints: [path.join(BRIDGE_DIR, 'index.ts')],
    bundle: true,
    platform: 'node',
    format: 'esm',
    outfile: outFile,
    logLevel: 'silent',
    plugins: [{
      name: 'deno-stubs',
      setup(b) {
        b.onResolve({ filter: /^https:\/\// }, (a) => ({ path: a.path, namespace: 'stub' }));
        b.onLoad({ filter: /.*/, namespace: 'stub' }, (a) => ({ contents: stubs[a.path] || 'export {}', loader: 'js' }));
      },
    }],
  });
  globalThis.Deno = { env: { get: (k) => ({ SUPABASE_URL: 'https://fake.supabase.co', SUPABASE_SERVICE_ROLE_KEY: 'fake-service-key' })[k] } };
  await import(pathToFileURL(outFile).href);
  await esbuild.build({ entryPoints: [path.resolve('supabase/functions/_shared/facebookVideoThumbnail.ts')], bundle: true, platform: 'node', format: 'esm', outfile: path.join(tmpDir, 'fbthumb.mjs'), logLevel: 'silent' });
  bundle = await esbuild.build({ entryPoints: [path.join(BRIDGE_DIR, 'helpers.ts')], bundle: true, platform: 'node', format: 'esm', write: false });
  const helpersFile = path.join(tmpDir, 'helpers.mjs');
  fs.writeFileSync(helpersFile, bundle.outputFiles[0].text);
  bundle = await import(pathToFileURL(helpersFile).href);
});

test.after(() => {
  server?.close();
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

test('M1. El esquema MCP declara video_file como archivo de ChatGPT y conserva image_file', () => {
  const tool = bundle.MCP_TOOL_DEFINITIONS.find((t) => t.name === 'create_or_publish_social_post');
  assert.deepEqual(tool._meta['openai/fileParams'], ['image_file', 'video_file']);
  for (const k of ['image_file', 'video_file', 'video_url', 'media_type', 'post_type', 'image_url', 'image_base64', 'openaiFileIdRefs']) {
    assert.ok(tool.inputSchema.properties[k], `falta ${k}`);
  }
});

test('M2. Detecta tipo real por bytes, duración y orientación (incluida rotación)', () => {
  assert.equal(bundle.sniffMediaBytes(FILES['/flyer.png'].bytes).mimeType, 'image/png');
  assert.equal(bundle.sniffMediaBytes(FILES['/flyer.jpg'].bytes).mimeType, 'image/jpeg');
  assert.equal(bundle.sniffMediaBytes(FILES['/reel.mp4'].bytes).mimeType, 'video/mp4');
  assert.equal(bundle.sniffMediaBytes(FILES['/rotated.mov'].bytes).mimeType, 'video/quicktime');
  assert.deepEqual(bundle.inspectMp4(FILES['/reel.mp4'].bytes), { durationSec: 21.5, width: 1080, height: 1920 });
  assert.deepEqual(bundle.inspectMp4(FILES['/rotated.mov'].bytes), { durationSec: 20, width: 1080, height: 1920 });
});

test('M3. Programa un Reel MP4 enviado en video_file como content_type=reel con respuesta completa', async () => {
  const db = await freshDb();
  const { result, isError } = await callTool(db, {
    ...baseArgs(),
    video_file: { file_id: 'file-1', download_url: `${baseUrl}/reel.mp4`, file_name: 'AI_LEAN_R01.mp4' },
  });
  assert.equal(isError, false, JSON.stringify(result));
  assert.equal(result.post_type, 'reel');
  assert.equal(result.media_type, 'video');
  assert.equal(result.file_name, 'AI_LEAN_R01.mp4');
  assert.equal(result.storage_status, 'stored');
  assert.equal(result.schedule_status, 'scheduled');
  assert.equal(result.scheduled_at, '2026-12-10T16:00:00.000Z');
  assert.equal(result.scheduled_at_el_salvador, '2026-12-10T10:00:00-06:00');
  assert.deepEqual(result.platforms, ['facebook']);
  assert.equal(result.duration_seconds, 21.5);
  assert.equal(result.dimensions, '1080x1920');
  assert.ok(result.post_id);
  const row = db.social_posts[0];
  assert.equal(row.content_type, 'reel');
  assert.equal(row.status, 'scheduled');
  assert.equal(row.company_id, COMPANY_A);
  assert.equal(db.__storage[0].contentType, 'video/mp4');
  assert.match(db.__storage[0].path, /^social\/company-a\/planning-[0-9a-f]{20}\.mp4$/);
});

test('M4. Reels por openaiFileIdRefs (GPT Actions), video_url, MIME octet-stream o MIME image/png erróneo', async () => {
  const cases = [
    { openaiFileIdRefs: [{ name: 'reel.mp4', id: 'file-2', mime_type: 'video/mp4', download_link: `${baseUrl}/reel.mp4` }] },
    { video_url: `${baseUrl}/reel.mp4` },
    { video_file: { file_id: 'f3', download_url: `${baseUrl}/reel-octet.bin` } },
    { image_file: { file_id: 'f4', download_url: `${baseUrl}/reel-png-mime.mp4`, mime_type: 'image/png' } },
    { video_file: { file_id: 'f5', download_url: `${baseUrl}/rotated.mov` } },
  ];
  for (const extra of cases) {
    const db = await freshDb();
    const { result, isError } = await callTool(db, { ...baseArgs(), ...extra });
    assert.equal(isError, false, JSON.stringify(result));
    assert.equal(result.post_type, 'reel', JSON.stringify(extra));
    assert.ok(db.__storage[0].contentType.startsWith('video/'));
  }
});

test('M5. PNG y JPG siguen funcionando igual (image_file, openaiFileIdRefs, image_url, base64)', async () => {
  const cases = [
    { image_file: { file_id: 'i1', download_url: `${baseUrl}/flyer.png`, mime_type: 'image/png' } },
    { openaiFileIdRefs: [{ name: 'ep.jpg', id: 'i2', mime_type: 'image/jpeg', download_link: `${baseUrl}/flyer.jpg` }] },
    { image_url: `${baseUrl}/flyer.jpg` },
    { image_base64: `data:image/png;base64,${PNG.toString('base64')}` },
  ];
  for (const extra of cases) {
    const db = await freshDb();
    const { result, isError } = await callTool(db, { ...baseArgs(), mode: 'draft', ...extra });
    assert.equal(isError, false, JSON.stringify(result));
    assert.equal(result.media_type, 'image');
    assert.equal(result.post_type, 'feed');
    assert.equal(db.social_posts[0].content_type, 'image');
    assert.equal(db.social_posts[0].status, 'draft');
  }
});

test('M6. Errores específicos: sin archivo, tamaño, horizontal como Reel, más de 90 s, enlace caído', async () => {
  const db = await freshDb();
  let r = await callTool(db, { ...baseArgs(), openaiFileIdRefs: [{ name: 'reel.mp4', id: 'file-x' }] });
  assert.equal(r.isError, true);
  assert.equal(r.result.error_code, 'NO_MEDIA_RECEIVED');
  assert.match(r.result.error, /video_file/);

  r = await callTool(db, { ...baseArgs(), video_file: { file_id: 'h', download_url: `${baseUrl}/huge.mp4` } });
  assert.equal(r.result.error_code, 'FILE_TOO_LARGE');

  r = await callTool(db, { ...baseArgs(), post_type: 'reel', video_file: { file_id: 'h', download_url: `${baseUrl}/horizontal.mp4` } });
  assert.equal(r.result.error_code, 'MEDIA_VALIDATION_FAILED');
  assert.match(r.result.error, /horizontal/);

  r = await callTool(db, { ...baseArgs(), post_type: 'reel', video_file: { file_id: 'l', download_url: `${baseUrl}/long-vertical.mp4` } });
  assert.match(r.result.error, /90 s/);

  r = await callTool(db, { ...baseArgs(), video_file: { file_id: 'x', download_url: `${baseUrl}/expired.mp4` } });
  assert.equal(r.result.error_code, 'DOWNLOAD_HTTP_ERROR');
  assert.match(r.result.error, /HTTP 404/);

  assert.equal(db.social_posts.length, 0, 'ningún error debe crear publicaciones');
});

test('M7. Video horizontal o largo sin post_type se programa como video normal con aviso', async () => {
  const db = await freshDb();
  const r = await callTool(db, { ...baseArgs(), video_file: { file_id: 'l', download_url: `${baseUrl}/long-vertical.mp4` } });
  assert.equal(r.isError, false);
  assert.equal(r.result.post_type, 'feed');
  assert.equal(db.social_posts[0].content_type, 'video');
  assert.ok(r.result.warnings.length > 0);
});

test('M8. Evita duplicados del mismo archivo en la misma fecha, permite otra fecha', async () => {
  const db = await freshDb();
  const args = { ...baseArgs(), video_file: { file_id: 'd', download_url: `${baseUrl}/reel.mp4` } };
  const first = await callTool(db, args);
  assert.equal(first.isError, false);
  const dup = await callTool(db, args);
  assert.equal(dup.isError, true);
  assert.equal(dup.result.error_code, 'DUPLICATE_POST');
  assert.equal(dup.result.existing_post_id, first.result.post_id);
  const other = await callTool(db, { ...args, scheduled_at: '2026-12-11T10:00:00-06:00' });
  assert.equal(other.isError, false);
  assert.equal(db.social_posts.length, 2);
});

test('M9. Aislamiento entre empresas y tokens inválidos', async () => {
  const db = await freshDb();
  const r = await callTool(
    db,
    { ...baseArgs(), page_names: ['Jimmy Arias AI + Lean'], video_file: { file_id: 'b', download_url: `${baseUrl}/reel.mp4` } },
    'arias_gpt_testB',
  );
  // La empresa B no puede apuntar a la página de A: cae a su propia página por defecto.
  assert.equal(r.isError, false, JSON.stringify(r.result));
  const row = db.social_posts[0];
  assert.equal(row.company_id, COMPANY_B);
  assert.deepEqual(row.target_account_ids.map((t) => t.account_id), ['fb-b']);
  assert.ok(db.__storage.every((s) => s.path.startsWith(`social/${COMPANY_B}/`)));

  globalThis.__fakeSupabase = makeFakeSupabase(db);
  const res = await globalThis.__bridgeHandler(new Request('https://x.supabase.co/functions/v1/arias-social-bridge/mcp', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: 'Bearer arias_gpt_desconocido' },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'create_or_publish_social_post', arguments: {} } }),
  }));
  assert.equal(res.status, 401);
  assert.equal(db.social_posts.length, 1);
});

test('M10. publish_now nunca se ejecuta en estas pruebas: draft no llama a Meta', async () => {
  const db = await freshDb();
  const origFetch = globalThis.fetch;
  const metaCalls = [];
  globalThis.fetch = (url, init) => {
    if (String(url).includes('/functions/v1/publish-')) metaCalls.push(String(url));
    return origFetch(url, init);
  };
  try {
    const r = await callTool(db, { ...baseArgs(), mode: 'draft', video_file: { file_id: 'n', download_url: `${baseUrl}/reel.mp4` } });
    assert.equal(r.result.schedule_status, 'draft');
    assert.equal(metaCalls.length, 0);
  } finally {
    globalThis.fetch = origFetch;
  }
});

// ── update_post_thumbnail ───────────────────────────────────────────────────
const WEBP = Buffer.concat([Buffer.from('RIFF'), Buffer.alloc(4), Buffer.from('WEBPVP8 '), crypto.randomBytes(64)]);
FILES['/cover.jpg'] = { bytes: JPG, type: 'image/jpeg' };
FILES['/cover.png'] = { bytes: PNG, type: 'image/png' };
FILES['/cover.webp'] = { bytes: WEBP, type: 'image/webp' };

function seedPost(db, overrides = {}) {
  const row = {
    id: crypto.randomUUID(),
    company_id: COMPANY_A,
    status: 'scheduled',
    content_type: 'reel',
    content_url: 'https://fake.supabase.co/storage/v1/object/public/marketing_assets/social/company-a/planning-abc.mp4',
    thumbnail_url: 'https://fake.supabase.co/storage/v1/object/public/marketing_assets/social/company-a/thumb-auto.jpg',
    captions: { default: 'Caption original', facebook: 'Caption original' },
    platforms: ['facebook', 'instagram'],
    target_account_ids: [{ platform: 'facebook', account_id: 'fb-a' }, { platform: 'instagram', account_id: 'ig-a' }],
    scheduled_at: '2026-12-10T16:00:00.000Z',
    published_at: null,
    results: {},
    deleted_at: null,
    created_at: new Date().toISOString(),
    ...overrides,
  };
  db.social_posts.push(row);
  return row;
}
const thumb = (post_id, extra = {}) => ({ post_id, thumbnail_file: { file_id: 't1', download_url: `${baseUrl}/cover.jpg`, file_name: 'R01_PORTADA.jpg' }, ...extra });
const callThumb = (db, args, token) => callTool(db, args, token, 'update_post_thumbnail');

async function withGraphSpy(fn) {
  const origFetch = globalThis.fetch;
  const calls = [];
  globalThis.fetch = async (url, init) => {
    const u = String(url);
    if (u.startsWith('https://graph.facebook.com/')) {
      const form = init?.body;
      calls.push({ url: u, is_preferred: form?.get?.('is_preferred'), token: form?.get?.('access_token'), hasSource: Boolean(form?.get?.('source')) });
      return new Response(JSON.stringify({ success: true }), { status: 200, headers: { 'Content-Type': 'application/json' } });
    }
    return origFetch(url, init);
  };
  try { return await fn(calls); } finally { globalThis.fetch = origFetch; }
}

test('T1. El esquema MCP expone update_post_thumbnail con thumbnail_file como archivo de ChatGPT', () => {
  const tool = bundle.MCP_TOOL_DEFINITIONS.find((t) => t.name === 'update_post_thumbnail');
  assert.ok(tool);
  assert.deepEqual(tool._meta['openai/fileParams'], ['thumbnail_file']);
  assert.deepEqual(tool.inputSchema.required, ['post_id']);
  for (const k of ['thumbnail_file', 'thumbnail_url', 'apply_to_published']) assert.ok(tool.inputSchema.properties[k], k);
});

test('T2. Reel programado: cambia solo la portada y conserva video, caption, páginas y fecha', async () => {
  const db = await freshDb();
  const post = seedPost(db);
  const before = JSON.parse(JSON.stringify(post));
  const { result, isError } = await withGraphSpy(async (calls) => {
    const r = await callThumb(db, thumb(post.id));
    assert.equal(calls.length, 0, 'un post no publicado no llama a Facebook');
    return r;
  });
  assert.equal(isError, false, JSON.stringify(result));
  assert.equal(result.thumbnail_active_in_crm, true);
  assert.equal(result.duplicated_or_republished, false);
  assert.match(result.thumbnail_url, /\/social\/company-a\/thumb-[0-9a-f]{20}\.jpg$/);
  assert.equal(result.previous_thumbnail_url, before.thumbnail_url);
  assert.equal(result.preserved.scheduled_at_el_salvador, '2026-12-10T10:00:00-06:00');
  assert.equal(result.platform_results.instagram.status, 'pending_publish');
  assert.equal(result.platform_results.facebook.status, 'pending_publish');
  assert.equal(db.social_posts.length, 1);
  const after = db.social_posts[0];
  for (const k of ['content_url', 'captions', 'platforms', 'target_account_ids', 'scheduled_at', 'status', 'content_type']) {
    assert.deepEqual(after[k], before[k], k);
  }
  assert.equal(after.thumbnail_url, result.thumbnail_url);
  assert.equal(db.__storage[0].contentType, 'image/jpeg');
});

test('T3. Acepta PNG por thumbnail_url y rechaza WEBP, video o falta de imagen con errores claros', async () => {
  const db = await freshDb();
  const post = seedPost(db, { status: 'draft', scheduled_at: null });
  let r = await callThumb(db, { post_id: post.id, thumbnail_url: `${baseUrl}/cover.png` });
  assert.equal(r.isError, false);
  assert.equal(r.result.file_type, 'image/png');
  r = await callThumb(db, { post_id: post.id, thumbnail_url: `${baseUrl}/cover.webp` });
  assert.equal(r.result.error_code, 'UNSUPPORTED_THUMBNAIL');
  r = await callThumb(db, { post_id: post.id, thumbnail_url: `${baseUrl}/reel.mp4` });
  assert.equal(r.result.error_code, 'UNSUPPORTED_THUMBNAIL');
  r = await callThumb(db, { post_id: post.id });
  assert.equal(r.result.error_code, 'NO_THUMBNAIL_RECEIVED');
  r = await callThumb(db, { thumbnail_url: `${baseUrl}/cover.png` });
  assert.equal(r.result.error_code, 'POST_ID_REQUIRED');
});

test('T4. Rechaza posts de imagen, de otra empresa, eliminados o publicándose', async () => {
  const db = await freshDb();
  const img = seedPost(db, { content_type: 'image' });
  const other = seedPost(db, { company_id: COMPANY_B });
  const deleted = seedPost(db, { deleted_at: new Date().toISOString() });
  const publishing = seedPost(db, { status: 'publishing' });
  assert.equal((await callThumb(db, thumb(img.id))).result.error_code, 'NOT_A_VIDEO_POST');
  assert.equal((await callThumb(db, thumb(other.id))).result.error_code, 'POST_NOT_FOUND');
  assert.equal((await callThumb(db, thumb(deleted.id))).result.error_code, 'POST_NOT_FOUND');
  assert.equal((await callThumb(db, thumb(publishing.id))).result.error_code, 'PUBLISH_IN_PROGRESS');
  assert.equal(db.social_posts.find((p) => p.id === other.id).thumbnail_url.includes('thumb-auto'), true);
});

test('T5. Ya publicado: sin apply_to_published no toca Facebook; Instagram se informa como no soportado', async () => {
  const db = await freshDb();
  const post = seedPost(db, {
    status: 'published',
    published_at: new Date().toISOString(),
    results: { 'facebook_fb-a': { success: true, result: { id: '1234567890' } }, instagram_ig: { success: true } },
  });
  await withGraphSpy(async (calls) => {
    const r = await callThumb(db, thumb(post.id));
    assert.equal(r.isError, false);
    assert.equal(r.result.platform_results.facebook.status, 'not_applied');
    assert.deepEqual(r.result.platform_results.facebook.video_ids, ['1234567890']);
    assert.equal(r.result.platform_results.instagram.status, 'not_supported');
    assert.equal(calls.length, 0);
  });
});

test('T6. Ya publicado con apply_to_published=true: cambia la portada en Facebook vía /{video}/thumbnails sin republicar', async () => {
  const db = await freshDb();
  db.social_accounts[0].access_token = 'page-token-a';
  const post = seedPost(db, {
    status: 'published',
    platforms: ['facebook'],
    results: { 'facebook_fb-a': { success: true, result: { id: '1234567890' } }, facebook: { post_id: '1234567890', published_as: 'reel' } },
  });
  await withGraphSpy(async (calls) => {
    const r = await callThumb(db, thumb(post.id, { apply_to_published: true }));
    assert.equal(r.isError, false, JSON.stringify(r.result));
    assert.equal(r.result.platform_results.facebook.status, 'applied');
    assert.equal(calls.length, 1);
    assert.match(calls[0].url, /\/v22\.0\/1234567890\/thumbnails$/);
    assert.equal(calls[0].is_preferred, 'true');
    assert.equal(calls[0].token, 'page-token-a');
    assert.equal(calls[0].hasSource, true);
    assert.ok(!calls.some((c) => /video_reels|\/videos|\/photos/.test(c.url)), 'no republica');
  });
  assert.equal(db.social_posts.length, 1);
  assert.equal(db.social_posts[0].status, 'published');
});

test('T7. findFacebookVideoIds reconoce los formatos de results y omite fotos y errores', async () => {
  const h = await import(pathToFileURL(path.join(tmpDir, 'fbthumb.mjs')).href);
  assert.deepEqual(h.findFacebookVideoIds({ facebook: { post_id: '111', published_as: 'reel' } }), [{ account_id: null, video_id: '111' }]);
  assert.deepEqual(h.findFacebookVideoIds({ facebook: { post_id: '9_222', published_as: 'photo' } }), []);
  assert.deepEqual(h.findFacebookVideoIds({ 'facebook_fb-a': { success: false, error: 'x' } }), []);
  assert.deepEqual(h.findFacebookVideoIds({ 'facebook_fb-a': { success: true, result: { id: '333' } }, facebook: { post_id: '333', published_as: 'video' } }), [{ account_id: 'fb-a', video_id: '333' }]);
});
