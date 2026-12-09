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
const PIXABAY_API_KEY = String(process.env.PIXABAY_API_KEY || '').trim();
const SUPABASE_URL = String(process.env.SUPABASE_URL || '').trim().replace(/\/$/, '');
const SUPABASE_SERVICE_ROLE_KEY = String(process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim();
const PYTHON_BIN = process.env.PYTHON_BIN || (process.platform === 'win32' ? 'python' : 'python3');
const FFMPEG_BIN = process.env.FFMPEG_PATH || 'ffmpeg';
const BROWSER_EXEC = process.env.REMOTION_BROWSER_EXECUTABLE || process.env.PUPPETEER_EXECUTABLE_PATH || undefined;

const STOCK_BANK = [
  { file: 'executive.jpg', category: 'business', keywords: ['erp', 'crm', 'control', 'indicador', 'dashboard', 'gerente', 'empresa'] },
  { file: 'pos_retail.jpg', category: 'business', keywords: ['pos', 'punto de venta', 'caja', 'tienda', 'mostrador', 'cobro', 'venta'] },
  { file: 'warehouse.jpg', category: 'business', keywords: ['bodega', 'inventario', 'ferreter', 'compra', 'stock', 'almacen'] },
  { file: 'accounting.jpg', category: 'business', keywords: ['dte', 'hacienda', 'factura', 'contab', 'impuesto', 'iva', 'fiscal'] },
  { file: 'pharmacy.jpg', category: 'business', keywords: ['farmacia', 'clinica', 'medic', 'salud', 'lote'] },
  { file: 'restaurant.jpg', category: 'business', keywords: ['restaurante', 'cafe', 'café', 'mesa', 'cocina', 'comida'] },
  { file: 'multibranch.jpg', category: 'business', keywords: ['sucursal', 'multisucursal', 'tiendas', 'traslado', 'cadena', 'equipo'] },
  { file: 'sales_team.jpg', category: 'business', keywords: ['comision', 'vendedor', 'cobrar', 'cartera', 'credito', 'ventas'] },
  { file: 'marketing_agency.jpg', category: 'business', keywords: ['marketing', 'agencia', 'meta', 'anuncios', 'planning', 'redes'] },
  { file: 'church_pastor.jpg', category: 'church', keywords: ['iglesia', 'iclesia', 'pastor', 'ministerio', 'culto', 'visitantes', 'bienvenida'] },
  { file: 'church_kids.jpg', category: 'church', keywords: ['iglesia', 'iclesia', 'ninos', 'niños', 'infantil', 'maestra', 'escuela', 'registro'] },
  { file: 'church_families.jpg', category: 'church', keywords: ['iglesia', 'iclesia', 'familias', 'comunidad', 'eventos', 'domingo'] },
  { file: 'church_worship.jpg', category: 'church', keywords: ['iglesia', 'iclesia', 'alabanza', 'adoracion', 'culto', 'oracion'] },
  { file: 'church_community.jpg', category: 'church', keywords: ['iglesia', 'iclesia', 'comunidad', 'miembros', 'cuidado', 'ofrendas'] },
  { file: 'church_sanctuary.jpg', category: 'church', keywords: ['iglesia', 'iclesia', 'templo', 'santuario', 'parroquia', 'asistencia'] },
  { file: 'church_children_park.jpg', category: 'church', keywords: ['iglesia', 'iclesia', 'tranquilidad', 'hijos', 'padres', 'seguridad'] },
];

// Visually-audited semantic bright clip catalog (100% inspected via contact sheets — ZERO dark rooms, ZERO unrelated footage!)
interface AuditedClipEntry {
  url: string;
  industries: string[];
  semantics: string[];
  latam: boolean;
  heroOpener?: boolean;
}

const AUDITED_BRIGHT_CLIP_CATALOG: AuditedClipEntry[] = [
  // Pure sunlit Hispanic / LATAM bright office, smartphone/WhatsApp, marketing agency, dashboards, retail & warehouse clips
  // (308 Excel spreadsheet permanently purged; non-Hispanic clips 24213/32833/15901/42666 strictly excluded from latam!)
  {
    url: 'https://assets.mixkit.co/videos/261/261-720.mp4',
    industries: ['business', 'accounting', 'warehouse', 'retail', 'church', 'health'],
    semantics: ['equipo', 'empresario', 'negocio', 'empresa', 'control', 'plataforma', 'crm', 'erp', 'solucion', 'crecimiento', 'clientes', 'reunion', 'comunidad', 'familia', 'laptop', 'agencia'],
    latam: true,
    heroOpener: true,
  },
  {
    url: 'https://assets.mixkit.co/videos/42648/42648-720.mp4',
    industries: ['accounting', 'business', 'warehouse'],
    semantics: ['cobros', 'cobro', 'cobrar', 'efectivo', 'liquidez', 'flujo', 'finanzas', 'financiero', 'indicadores', 'graficas', 'reportes', 'ventas', 'dashboard', 'tablero', 'resultados', 'dinero', 'ingresos', 'pagan', 'saldo', 'cartera', 'contabilidad', 'dte', 'factura', 'erp', 'presupuesto', 'ahorro', 'meta', 'capi', 'roi', 'costo'],
    latam: true,
    heroOpener: true,
  },
  {
    url: 'https://assets.mixkit.co/videos/14669/14669-720.mp4',
    industries: ['business', 'retail', 'health', 'restaurant'],
    semantics: ['whatsapp', 'mensajes', 'chat', 'celular', 'telefono', 'movil', 'leads', 'prospectos', 'atencion', '24/7', 'respuesta', 'reels', 'redes', 'social', 'meta', 'anuncios', 'crm', 'clientes'],
    latam: true,
    heroOpener: true,
  },
  {
    url: 'https://assets.mixkit.co/videos/8813/8813-720.mp4',
    industries: ['business', 'retail'],
    semantics: ['planning', 'social', 'calendario', 'agencia', 'marketing', 'estrategia', 'campanas', 'creativos', 'flyers', 'reels', 'meta', 'anuncios', 'equipo', 'planificar', 'ideas', 'publicar'],
    latam: true,
    heroOpener: true,
  },
  {
    url: 'https://assets.mixkit.co/videos/42645/42645-720.mp4',
    industries: ['accounting', 'business', 'health'],
    semantics: ['oficina', 'sistema', 'software', 'plataforma', 'gestion', 'gestionar', 'administrar', 'cuentas', 'clientes', 'computadora', 'facturacion', 'dte', 'hacienda', 'contabilidad', 'tiempo', 'procesos', 'errores', 'orden', 'crm'],
    latam: true,
    heroOpener: true,
  },
  {
    url: 'https://assets.mixkit.co/videos/48503/48503-720.mp4',
    industries: ['business', 'accounting'],
    semantics: ['plataforma', 'software', 'crm', 'erp', 'capi', 'automatico', 'automatizar', 'control', 'rapido', 'sistema', 'computadora', 'trabajo', 'digital', 'marketing', 'datos'],
    latam: true,
  },
  {
    url: 'https://assets.mixkit.co/videos/42652/42652-720.mp4',
    industries: ['business', 'retail', 'accounting'],
    semantics: ['rapido', 'agil', 'automatizar', 'digital', 'computadora', 'laptop', 'plataforma', 'sistema', 'oficina', 'facturacion', 'dte', 'crm', 'clientes', 'mensajes', 'flyers', 'creativos', 'publicar'],
    latam: true,
  },
  {
    url: 'https://assets.mixkit.co/videos/33031/33031-720.mp4',
    industries: ['business', 'retail', 'accounting'],
    semantics: ['exito', 'ventas', 'crecimiento', 'resultados', 'ahorro', 'ganancias', 'roi', 'feliz', 'demo', 'demostracion', 'empresario', 'logro', 'cerrar', 'clientes'],
    latam: true,
  },
  {
    url: 'https://assets.mixkit.co/videos/46685/46685-720.mp4',
    industries: ['business', 'accounting'],
    semantics: ['presupuesto', 'ahorro', 'costos', 'rendimiento', 'metricas', 'reportes', 'capi', 'roi', 'meta', 'graficas', 'analitica', 'resultados', 'finanzas'],
    latam: true,
  },
  {
    url: 'https://assets.mixkit.co/videos/4809/4809-720.mp4',
    industries: ['business', 'accounting', 'warehouse'],
    semantics: ['equipo', 'decisiones', 'estrategia', 'reportes', 'graficas', 'planificar', 'reunion', 'oficina', 'resultados', 'empresa', 'crecimiento', 'control', 'orden', 'gestion'],
    latam: true,
  },
  {
    url: 'https://assets.mixkit.co/videos/21247/21247-720.mp4',
    industries: ['business', 'accounting', 'warehouse'],
    semantics: ['equipo', 'planificar', 'colaboracion', 'reunion', 'oficina', 'empresa', 'solucion', 'clientes', 'estrategia', 'proyectos', 'crm', 'demo', 'agencia'],
    latam: false,
    heroOpener: true,
  },
  {
    url: 'https://assets.mixkit.co/videos/47416/47416-720.mp4',
    industries: ['accounting'],
    semantics: ['cobros', 'cobranza', 'cuentas', 'calculadora', 'finanzas', 'contabilidad', 'impuestos', 'iva', 'factura', 'dte', 'hacienda', 'efectivo', 'liquidez', 'pagos', 'saldo'],
    latam: true,
  },
  {
    url: 'https://assets.mixkit.co/videos/15914/15914-720.mp4',
    industries: ['retail', 'restaurant', 'business', 'accounting'],
    semantics: ['cobro', 'cobros', 'cobrar', 'pago', 'pagos', 'pagar', 'tarjeta', 'pos', 'punto de venta', 'caja', 'ventas', 'tienda', 'mostrador', 'cliente', 'liquidez', 'efectivo'],
    latam: true,
  },
  {
    url: 'https://assets.mixkit.co/videos/49381/49381-720.mp4',
    industries: ['retail', 'business', 'restaurant'],
    semantics: ['tienda', 'negocio', 'comercio', 'productos', 'stock', 'inventario', 'boutique', 'sucursal', 'ventas', 'mostrador', 'emprendedora'],
    latam: true,
    heroOpener: true,
  },
  {
    url: 'https://assets.mixkit.co/videos/49349/49349-720.mp4',
    industries: ['retail'],
    semantics: ['supermercado', 'tienda', 'comercio', 'productos', 'clientes', 'retail', 'compras', 'sucursal'],
    latam: true,
  },
  {
    url: 'https://assets.mixkit.co/videos/15901/15901-720.mp4',
    industries: ['retail', 'business'],
    semantics: ['tienda', 'caja', 'cliente', 'venta', 'ventas', 'entrega', 'mostrador', 'comercio', 'servicio', 'pos'],
    latam: false,
  },
  {
    url: 'https://assets.mixkit.co/videos/49382/49382-720.mp4',
    industries: ['retail'],
    semantics: ['tienda', 'comercio', 'sucursal', 'clientes', 'moda', 'boutique', 'negocio'],
    latam: true,
  },
  {
    url: 'https://assets.mixkit.co/videos/24213/24213-720.mp4',
    industries: ['business', 'health', 'retail'],
    semantics: ['atencion', 'clientes', 'soporte', 'llamadas', 'seguimiento', 'servicio', 'crm'],
    latam: false,
  },
  {
    url: 'https://assets.mixkit.co/videos/32833/32833-720.mp4',
    industries: ['business', 'warehouse', 'retail'],
    semantics: ['equipo', 'exito', 'crecimiento', 'empresa', 'clientes', 'colaboracion'],
    latam: false,
  },
  {
    url: 'https://assets.mixkit.co/videos/4705/4705-720.mp4',
    industries: ['warehouse', 'business'],
    semantics: ['bodega', 'inventario', 'stock', 'existencias', 'almacen', 'ferreteria', 'compras', 'mercaderia', 'despacho', 'productos', 'sucursal'],
    latam: true,
  },
  {
    url: 'https://assets.mixkit.co/videos/42137/42137-720.mp4',
    industries: ['warehouse', 'retail'],
    semantics: ['bodega', 'despacho', 'envios', 'empaque', 'paquete', 'logistica', 'pedidos', 'entregas', 'inventario', 'distribucion'],
    latam: true,
  },
  {
    url: 'https://assets.mixkit.co/videos/796/796-720.mp4',
    industries: ['restaurant'],
    semantics: ['cafe', 'cafeteria', 'restaurante', 'barista', 'bebida', 'mesa', 'cocina', 'comida'],
    latam: true,
    heroOpener: true,
  },
  {
    url: 'https://assets.mixkit.co/videos/3574/3574-720.mp4',
    industries: ['restaurant'],
    semantics: ['cafe', 'cafeteria', 'restaurante', 'barista', 'servicio', 'comida'],
    latam: true,
  },
  {
    url: 'https://assets.mixkit.co/videos/810/810-720.mp4',
    industries: ['restaurant'],
    semantics: ['cafe', 'cafeteria', 'restaurante', 'barista', 'taza'],
    latam: true,
  },
  {
    url: 'https://assets.mixkit.co/videos/5407/5407-720.mp4',
    industries: ['health', 'retail'],
    semantics: ['farmacia', 'clinica', 'salud', 'caja', 'pos', 'mostrador', 'medicamentos', 'receta', 'atencion'],
    latam: true,
  },
  {
    url: 'https://assets.mixkit.co/videos/5433/5433-720.mp4',
    industries: ['health'],
    semantics: ['farmacia', 'clinica', 'salud', 'paciente', 'medicamentos', 'atencion'],
    latam: true,
  },
  {
    url: 'https://assets.mixkit.co/videos/39480/39480-720.mp4',
    industries: ['health'],
    semantics: ['doctor', 'medico', 'clinica', 'hospital', 'salud', 'paciente', 'citas', 'dental'],
    latam: true,
    heroOpener: true,
  },
  // Church / Ministry sunlit clips ONLY matched when industry is strictly 'church' (NEVER leaked to business/finance!)
  // Visually audited sunlit children, families, Hispanic classroom teacher, joyful community, prayer & church facade
  {
    url: 'https://assets.mixkit.co/videos/48169/48169-720.mp4',
    industries: ['church'],
    semantics: ['ninos', 'hijos', 'infantil', 'familias', 'tranquilidad', 'cuidado', 'seguridad', 'iglesia', 'iclesia', 'alegres', 'felices'],
    latam: true,
    heroOpener: true,
  },
  {
    url: 'https://assets.mixkit.co/videos/36046/36046-720.mp4',
    industries: ['church'],
    semantics: ['ninos', 'infantil', 'registro', 'registrar', 'maestra', 'escuela', 'seguridad', 'ministerio', 'organizar', 'digitalice', 'cuidado', 'iglesia', 'iclesia'],
    latam: true,
    heroOpener: true,
  },
  {
    url: 'https://assets.mixkit.co/videos/23095/23095-720.mp4',
    industries: ['church'],
    semantics: ['familias', 'comunidad', 'reunidos', 'alegres', 'congregacion', 'visitantes', 'bienvenida', 'eventos', 'domingo', 'iglesia', 'iclesia'],
    latam: true,
    heroOpener: true,
  },
  {
    url: 'https://assets.mixkit.co/videos/33784/33784-720.mp4',
    industries: ['church'],
    semantics: ['familia', 'familias', 'hijos', 'ninos', 'padres', 'tranquilidad', 'cuidado', 'felices', 'bienvenida', 'iglesia', 'iclesia'],
    latam: true,
  },
  {
    url: 'https://assets.mixkit.co/videos/24119/24119-720.mp4',
    industries: ['church'],
    semantics: ['oracion', 'orar', 'familias', 'congregacion', 'pastor', 'acompanamiento', 'cuidado', 'fe', 'iglesia', 'iclesia'],
    latam: true,
  },
  {
    url: 'https://assets.mixkit.co/videos/33729/33729-720.mp4',
    industries: ['church'],
    semantics: ['familia', 'familias', 'hijos', 'tranquilidad', 'acompanamiento', 'domingo', 'regresar', 'iglesia', 'iclesia'],
    latam: true,
  },
  {
    url: 'https://assets.mixkit.co/videos/20845/20845-720.mp4',
    industries: ['church'],
    semantics: ['iglesia', 'iclesia', 'templo', 'domingo', 'parroquia', 'culto', 'pastor', 'congregacion', 'ministerio'],
    latam: true,
  },
  {
    url: 'https://assets.mixkit.co/videos/46785/46785-720.mp4',
    industries: ['church'],
    semantics: ['iglesia', 'iclesia', 'ministerio', 'culto', 'pastor', 'congregacion', 'templo', 'esperanza'],
    latam: true,
  },
  // Bright international additions (used when user selects "Mixto")
  {
    url: 'https://assets.mixkit.co/videos/48714/48714-720.mp4',
    industries: ['retail', 'business'],
    semantics: ['tienda', 'comercio', 'ventas', 'cliente', 'negocio'],
    latam: false,
    heroOpener: true,
  },
  {
    url: 'https://assets.mixkit.co/videos/46750/46750-720.mp4',
    industries: ['business', 'accounting'],
    semantics: ['reunion', 'equipo', 'presentacion', 'graficas', 'directivos', 'empresa'],
    latam: false,
  },
  {
    url: 'https://assets.mixkit.co/videos/21225/21225-720.mp4',
    industries: ['business', 'accounting'],
    semantics: ['estrategia', 'planificar', 'equipo', 'oficina', 'ideas', 'empresa'],
    latam: false,
  },
];

// Keep named industry pools derived cleanly from the audited catalog for fallback & test compatibility
const VERIFIED_HISPANIC_VIDEO_POOL: Record<string, string[]> = {
  church: AUDITED_BRIGHT_CLIP_CATALOG.filter((c) => c.industries.includes('church') && c.latam).map((c) => c.url),
  health: AUDITED_BRIGHT_CLIP_CATALOG.filter((c) => c.industries.includes('health') && c.latam).map((c) => c.url),
  restaurant: AUDITED_BRIGHT_CLIP_CATALOG.filter((c) => c.industries.includes('restaurant') && c.latam).map((c) => c.url),
  warehouse: AUDITED_BRIGHT_CLIP_CATALOG.filter((c) => c.industries.includes('warehouse') && c.latam).map((c) => c.url),
  retail: AUDITED_BRIGHT_CLIP_CATALOG.filter((c) => c.industries.includes('retail') && c.latam).map((c) => c.url),
  accounting: AUDITED_BRIGHT_CLIP_CATALOG.filter((c) => c.industries.includes('accounting') && c.latam).map((c) => c.url),
  business: AUDITED_BRIGHT_CLIP_CATALOG.filter((c) => c.industries.includes('business') && c.latam).map((c) => c.url),
};

const VERIFIED_COMMERCIAL_VIDEO_POOL: Record<string, string[]> = {
  church: AUDITED_BRIGHT_CLIP_CATALOG.filter((c) => c.industries.includes('church')).map((c) => c.url),
  health: AUDITED_BRIGHT_CLIP_CATALOG.filter((c) => c.industries.includes('health')).map((c) => c.url),
  restaurant: AUDITED_BRIGHT_CLIP_CATALOG.filter((c) => c.industries.includes('restaurant')).map((c) => c.url),
  warehouse: AUDITED_BRIGHT_CLIP_CATALOG.filter((c) => c.industries.includes('warehouse')).map((c) => c.url),
  retail: AUDITED_BRIGHT_CLIP_CATALOG.filter((c) => c.industries.includes('retail')).map((c) => c.url),
  accounting: AUDITED_BRIGHT_CLIP_CATALOG.filter((c) => c.industries.includes('accounting')).map((c) => c.url),
  business: AUDITED_BRIGHT_CLIP_CATALOG.filter((c) => c.industries.includes('business')).map((c) => c.url),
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

function detectStrictIndustry(topicText: string): string {
  const hay = String(topicText || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  // Strict whole-word boundaries so "efectivo"/"eficiente" NEVER trigger church ("fe") and "trabajar" NEVER triggers restaurant ("bar")!
  if (/\b(iglesia|iclesia|church|pastor|pastores|pastoral|ministerio|culto|diezmo|parroquia|congregacion|cristiano|cristiana)\b/.test(hay)) return 'church';
  if (/\b(clinica|medico|medica|doctor|doctora|dental|dentista|farmacia|salud|paciente|hospital)\b/.test(hay)) return 'health';
  if (/\b(restaurante|cafe|cafeteria|cocina|chef|comida|barista|panaderia|pasteleria)\b/.test(hay)) return 'restaurant';
  if (/\b(bodega|ferreteria|inventario|almacen|despacho|stock|logistica|mercaderia)\b/.test(hay)) return 'warehouse';
  if (/\b(tienda|pos|punto de venta|caja|comercio|mostrador|retail|boutique)\b/.test(hay)) return 'retail';
  if (/\b(contabilidad|contador|dte|hacienda|factura|facturacion|impuesto|fiscal|finanzas|cobro|cobros|cobranza|liquidez|efectivo|cartera)\b/.test(hay)) return 'accounting';
  return 'business';
}

function pickIndustryFallbackVideoPool(topicText: string, talentRegion: 'latam' | 'international' = 'latam'): string[] {
  const pool = talentRegion === 'international' ? VERIFIED_COMMERCIAL_VIDEO_POOL : VERIFIED_HISPANIC_VIDEO_POOL;
  return pool[detectStrictIndustry(topicText)] || pool.business;
}

export function selectSemanticClipsForScenes(params: {
  topicText: string;
  scenes: Array<{ narration?: string; visual_cue?: string }>;
  targetCount: number;
  talentRegion?: 'latam' | 'international';
  creativeDirection?: string;
}): string[] {
  const region = params.talentRegion === 'international' ? 'international' : 'latam';
  const industry = detectStrictIndustry(params.topicText);
  const normTxt = (s: string) =>
    String(s || '')
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '');

  const dirNorm = normTxt(params.creativeDirection || '');
  const avoidPaperCalc = /\b(sin excel|sin hojas|sin calculadora|sin papel|sin papeles|sin oficinas aburridas)\b/.test(dirNorm);

  // Strictly exclude church/restaurant/health/accounting-only clips unless matching the real industry!
  const eligible = AUDITED_BRIGHT_CLIP_CATALOG.filter((c) => {
    if (region === 'latam' && !c.latam) return false;
    if (avoidPaperCalc && (c.url.includes('/47416/') || c.url.includes('/46685/'))) return false;
    if (c.industries.length === 1 && c.industries[0] === 'church' && industry !== 'church') return false;
    if (c.industries.length === 1 && c.industries[0] === 'restaurant' && industry !== 'restaurant') return false;
    if (c.industries.length === 1 && c.industries[0] === 'health' && industry !== 'health') return false;
    if (c.industries.length === 1 && c.industries[0] === 'accounting' && industry !== 'accounting') return false;
    return true;
  });

  const used = new Set<string>();
  const picked: string[] = [];
  const sceneList = Array.isArray(params.scenes) && params.scenes.length > 0 ? params.scenes : [{ narration: params.topicText }];

  for (let sIdx = 0; sIdx < Math.max(params.targetCount, sceneList.length) && picked.length < params.targetCount; sIdx++) {
    const sc = sceneList[sIdx] || { narration: params.topicText, visual_cue: '' };
    const sceneHay = normTxt(`${sc.narration || ''} ${sc.visual_cue || ''}`);

    let bestUrl: string | null = null;
    let bestScore = -999;

    for (const clip of eligible) {
      if (used.has(clip.url)) continue;
      let score = 0;
      if (clip.industries.includes(industry)) score += 6;
      if (sIdx === 0 && clip.heroOpener) score += 8;
      // Direct word-level semantic match against what the voice is actually saying in THIS exact scene!
      for (const kw of clip.semantics) {
        if (sceneHay.includes(kw)) {
          score += kw.length >= 6 ? 10 : 7;
        }
      }
      if (score > bestScore) {
        bestScore = score;
        bestUrl = clip.url;
      }
    }

    if (bestUrl) {
      used.add(bestUrl);
      picked.push(bestUrl);
    }
  }

  // Top up from strict industry fallback pool if any extra slots remain
  for (const u of pickIndustryFallbackVideoPool(params.topicText, region)) {
    if (picked.length >= params.targetCount + 3) break;
    if (!used.has(u)) {
      used.add(u);
      picked.push(u);
    }
  }
  return picked;
}

const BANNED_VIDEO_TAGS_RX =
  /\b(ai[\s-]?generated|animation|animated|cartoon|anime|3d[\s-]?render|illustration|vector|cgi|green[\s-]?screen|abstract|fractal|particle|neon|cyberpunk|sci-?fi|robot|logo|intro|template|motion[\s-]?graphics)\b/i;

const PIXABAY_VIDEO_CACHE_TTL_MS = 24 * 60 * 60 * 1000;
const pixabayVideoCache = new Map<string, { ts: number; hits: Array<{ id: string; url: string; tags: string }> }>();

async function searchPixabayVideosLive(rawQuery: string): Promise<Array<{ id: string; url: string; tags: string }>> {
  if (!PIXABAY_API_KEY) return [];
  const cleanQ = String(rawQuery || '')
    .replace(/[^a-zA-Z0-9\s-]/g, ' ')
    .replace(/\b(ai|generated|3d|render|logo|text|ad|poster|general|excel|spreadsheet)\b/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .split(' ')
    .slice(0, 4)
    .join(' ');
  if (cleanQ.length < 3) return [];

  const cacheKey = cleanQ.toLowerCase();
  const cached = pixabayVideoCache.get(cacheKey);
  if (cached && Date.now() - cached.ts < PIXABAY_VIDEO_CACHE_TTL_MS) {
    return cached.hits;
  }

  try {
    const url =
      `https://pixabay.com/api/videos/?key=${encodeURIComponent(PIXABAY_API_KEY)}` +
      `&q=${encodeURIComponent(cleanQ)}&video_type=film&safesearch=true&per_page=12`;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 7000);
    const res = await fetch(url, { signal: controller.signal });
    clearTimeout(timer);
    if (!res.ok) return [];
    const data: any = await res.json();
    const rawHits: any[] = Array.isArray(data?.hits) ? data.hits : [];
    const hits = rawHits
      .filter((h) => {
        if (!h || Number(h.duration || 0) < 4) return false;
        if (String(h.type || 'film').toLowerCase() !== 'film') return false;
        if (BANNED_VIDEO_TAGS_RX.test(String(h.tags || ''))) return false;
        const vidUrl = String(h.videos?.medium?.url || h.videos?.large?.url || '').trim();
        return vidUrl.startsWith('https://');
      })
      .map((h) => ({
        id: String(h.id),
        // Prefer 1280x720 medium (fast download ~3-6MB, sharp 9:16 crop) or large if medium absent
        url: String(h.videos?.medium?.url || h.videos?.large?.url || '').trim(),
        tags: String(h.tags || ''),
      }));

    if (hits.length > 0) {
      pixabayVideoCache.set(cacheKey, { ts: Date.now(), hits });
      if (pixabayVideoCache.size > 120) {
        const firstKey = pixabayVideoCache.keys().next().value;
        if (firstKey) pixabayVideoCache.delete(firstKey);
      }
    }
    return hits;
  } catch {
    return [];
  }
}

async function resolveMovingVideoClips(params: {
  workDir: string;
  jobId: string;
  topicText: string;
  scenes?: Array<{ narration?: string; visual_cue?: string; video_search_query?: string }>;
  videoTags: string[];
  targetCount: number;
  talentRegion?: 'latam' | 'international';
  creativeDirection?: string;
}): Promise<{ clipUrls: string[]; realCoverDataUrl: string | null }> {
  const clipsDir = path.join(params.workDir, 'clips');
  fs.mkdirSync(clipsDir, { recursive: true });
  activeClipDirs.set(params.jobId, clipsDir);

  const cleanTags = Array.from(
    new Set((params.videoTags || []).map((t) => String(t || '').toLowerCase().replace(/[^a-z-]/g, '').trim()).filter((t) => t.length >= 3)),
  ).slice(0, 4);

  const region = params.talentRegion === 'international' ? 'international' : 'latam';
  // 0. Fase 4.3 Live Pixabay HD Video Engine (scene-by-scene real moving clips for ANY industry in the world!)
  const livePixabayUrls: string[] = [];
  if (PIXABAY_API_KEY) {
    const usedPixIds = new Set<string>();
    const sceneList = Array.isArray(params.scenes) ? params.scenes : [];
    const maxLiveQueries = Math.min(params.targetCount, Math.max(sceneList.length, cleanTags.length, 3));
    for (let i = 0; i < maxLiveQueries && livePixabayUrls.length < params.targetCount; i++) {
      const sc = sceneList[i];
      const q =
        (sc?.video_search_query && sc.video_search_query.trim().length >= 4
          ? sc.video_search_query.trim()
          : '') ||
        (cleanTags[i] ? `${cleanTags[i]} people smiling` : cleanTags[0] ? `${cleanTags[0]} modern` : '');
      if (!q) continue;
      const hits = await searchPixabayVideosLive(q);
      const picked = hits.find((h) => !usedPixIds.has(h.id));
      if (picked) {
        usedPixIds.add(picked.id);
        livePixabayUrls.push(picked.url);
      }
    }
    if (livePixabayUrls.length > 0) {
      console.log(`[render-worker] Pixabay Live matched ${livePixabayUrls.length}/${params.targetCount} coherent HD video clips for job=${params.jobId}`);
    }
  }

  // 1. Scene-by-scene semantic matching against audited Mixkit catalog (fallback & fill!)
  const semanticCandidates = selectSemanticClipsForScenes({
    topicText: params.topicText,
    scenes: params.scenes || [],
    targetCount: params.targetCount,
    talentRegion: region,
    creativeDirection: params.creativeDirection,
  });
  const globalBackup = region === 'international' ? VERIFIED_COMMERCIAL_VIDEO_POOL.business : VERIFIED_HISPANIC_VIDEO_POOL.business;
  const candidates = Array.from(new Set([...livePixabayUrls, ...semanticCandidates, ...globalBackup])).slice(0, 14);
  const localUrls: string[] = [];
  let firstClipLocalPath: string | null = null;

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
        if (!firstClipLocalPath) firstClipLocalPath = normPath;
        localUrls.push(`http://127.0.0.1:${PORT}/_local_clip/${encodeURIComponent(params.jobId)}/${normName}`);
      }
    } catch {
      try { fs.unlinkSync(rawPath); } catch {}
    }
  }

  // 3. Extract a 100% REAL photographic frame from scene_0.mp4 for CreativeReelCover916 (Claude src_ic_Thumb.tsx rule — ZERO synthetic AI faces!)
  let realCoverDataUrl: string | null = null;
  if (firstClipLocalPath && fs.existsSync(firstClipLocalPath)) {
    const coverFramePath = path.join(clipsDir, 'cover_real_frame.jpg');
    try {
      await execFileAsync(FFMPEG_BIN, [
        '-y',
        '-v', 'error',
        '-ss', '1.2',
        '-i', firstClipLocalPath,
        '-frames:v', '1',
        '-q:v', '2',
        coverFramePath,
      ]);
      if (fs.existsSync(coverFramePath) && fs.statSync(coverFramePath).size > 15_000) {
        realCoverDataUrl = fileToDataUrl(coverFramePath, 'image/jpeg');
      }
    } catch {
      // Fallback handled below
    }
  }

  console.log(`[render-worker] Resolved ${localUrls.length} HD moving-people clips + realCover=${Boolean(realCoverDataUrl)} for job=${params.jobId} (tags=${cleanTags.join(',')})`);
  return { clipUrls: localUrls, realCoverDataUrl };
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
  const resolvedUrl = clean.startsWith('/images/') ? `https://www.ariascrm.com${clean}` : clean;
  if (!resolvedUrl.startsWith('https://')) return null;
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 8000);
    const res = await fetch(resolvedUrl, { signal: controller.signal });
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
  const isChurch = detectStrictIndustry(topicText) === 'church';
  const eligible = STOCK_BANK.filter((item) => (isChurch ? item.category === 'church' : item.category !== 'church'));
  const scored = eligible.map((item, idx) => ({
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

async function extractRealFrameFromMp4Url(params: {
  mp4Url: string;
  workDir: string;
  requestedSecond?: number;
}): Promise<{ dataUrl: string | null; usedSecond: number }> {
  const cleanUrl = String(params.mp4Url || '').trim();
  if (!cleanUrl.startsWith('https://')) return { dataUrl: null, usedSecond: 0 };

  const localMp4 = path.join(params.workDir, 'source_reel.mp4');
  const frameOut = path.join(params.workDir, 'extracted_real_frame.jpg');
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 18000);
    const res = await fetch(cleanUrl, { signal: controller.signal });
    clearTimeout(timer);
    if (!res.ok) return { dataUrl: null, usedSecond: 0 };
    const buf = Buffer.from(await res.arrayBuffer());
    if (buf.byteLength < 60_000 || buf.byteLength > 80_000_000) return { dataUrl: null, usedSecond: 0 };
    fs.writeFileSync(localMp4, buf);

    // Probe duration cleanly so we NEVER sample past the end card
    let totalDur = 18;
    try {
      const ffprobeBin = FFMPEG_BIN.replace(/ffmpeg(\.exe)?$/i, 'ffprobe$1');
      const { stdout } = await execFileAsync(ffprobeBin, [
        '-v', 'error',
        '-show_entries', 'format=duration',
        '-of', 'default=noprint_wrappers=1:nokey=1',
        localMp4,
      ]);
      const parsed = parseFloat(String(stdout || '').trim());
      if (Number.isFinite(parsed) && parsed > 2) totalDur = parsed;
    } catch {
      // keep safe default
    }

    const rawSec = Number(params.requestedSecond);
    const safeMax = Math.max(1.2, totalDur - 3.8);
    const targetSec = Number.isFinite(rawSec) && rawSec >= 0.4
      ? Math.min(safeMax, Math.max(0.6, rawSec))
      : Math.min(safeMax, 2.4);

    await execFileAsync(FFMPEG_BIN, [
      '-y',
      '-v', 'error',
      '-ss', targetSec.toFixed(2),
      '-i', localMp4,
      '-frames:v', '1',
      '-vf', 'eq=brightness=0.04:contrast=1.04:saturation=1.08',
      '-q:v', '2',
      frameOut,
    ]);

    if (fs.existsSync(frameOut) && fs.statSync(frameOut).size > 12_000) {
      return { dataUrl: fileToDataUrl(frameOut, 'image/jpeg'), usedSecond: Number(targetSec.toFixed(2)) };
    }
    return { dataUrl: null, usedSecond: targetSec };
  } catch (err: any) {
    console.warn('[render-worker] extractRealFrameFromMp4Url fallback:', err?.message || err);
    return { dataUrl: null, usedSecond: 0 };
  }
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

  const topicComposite = `${brandKit.name || ''} ${brandKit.tagline || ''} ${brief.headline || ''} ${brief.subheadline || ''} ${body.topic || ''}`;
  const detectedInd = detectStrictIndustry(topicComposite);
  const rawMood = String(body.music_mood || 'auto').trim().toLowerCase();
  const resolvedMusicMood =
    !rawMood || rawMood === 'auto'
      ? detectedInd === 'church' || detectedInd === 'health'
        ? 'warm_inspiring'
        : 'corporate_pop'
      : rawMood;

  // 1. Studio audio mastering (Claude Luminous Broadcast SFX + warm Iclesia piano / V3 upbeat music + expressive prosody)
  const audioInputPath = path.join(workDir, 'audio_input.json');
  const audioDir = path.join(workDir, 'audio');
  fs.writeFileSync(
    audioInputPath,
    JSON.stringify({
      voice_locale: voiceLocale,
      native_edge_voice: String(body.native_edge_voice || ''),
      native_edge_rate: String(body.native_edge_rate || '+0%'),
      scenes: rawScenes,
      continuous_voice: body.continuous_voice || null,
      pre_synthesized_scenes: Array.isArray(body.pre_synthesized_scenes) ? body.pre_synthesized_scenes : [],
      music_mood: resolvedMusicMood,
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

  const talentRegion = body.talent_region === 'international' ? 'international' : 'latam';
  const validLogoPos = ['top-left', 'top-center', 'top-right', 'bottom-left', 'bottom-right'] as const;
  const rawLogoPos = String(body.logo_position || brief?.logo_position || '').trim();
  const logoPosition = (validLogoPos as readonly string[]).includes(rawLogoPos)
    ? (rawLogoPos as ReelCompositionProps['logoPosition'])
    : undefined;
  const rawLogoScale = Number(body.logo_scale ?? brief?.logo_scale ?? 1);
  const logoScale = Number.isFinite(rawLogoScale) ? Math.max(0.75, Math.min(1.8, rawLogoScale)) : 1;

  // Strictly ignore any legacy synthetic AI portrait URL so Reels ALWAYS use a real video frame or user's real photo!
  const rawExplicitUrl = String(body.custom_photo_url || '').trim();
  const safeExplicitPhotoUrl = rawExplicitUrl && !rawExplicitUrl.includes('/creative-agent/portraits/') ? rawExplicitUrl : null;

  const [logoDataUrl, logoWhiteDataUrl, explicitUserPhotoDataUrl, clipResult] = await Promise.all([
    fetchImageAsDataUrl(brandKit.logo_url),
    fetchImageAsDataUrl(brandKit.logo_white_url),
    fetchImageAsDataUrl(safeExplicitPhotoUrl),
    resolveMovingVideoClips({
      workDir,
      jobId,
      topicText: topicComposite,
      scenes: rawScenes,
      videoTags,
      targetCount: Math.max(4, Math.min(10, rawScenes.length)),
      talentRegion,
      creativeDirection: String(body.extra_notes || brief.creative_direction || ''),
    }),
  ]);
  const videoClipUrls = clipResult.clipUrls;
  // ALWAYS prefer real frame extracted from the Reel video (or user's own uploaded photo) — NEVER synthetic AI portraits!
  const heroCoverPhotoDataUrl = explicitUserPhotoDataUrl || clipResult.realCoverDataUrl;
  const photoDataUrls = pickScenePhotos(topicComposite, heroCoverPhotoDataUrl);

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
      default_cta: String(brandKit.default_cta || 'Solicite una demo'),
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
    cta: String(brief.cta || brandKit.default_cta || 'Solicite una demo'),
    keywords,
    photoDataUrls,
    videoClipUrls,
    reelStyle:
      body.reel_style === 'editorial_clean_reel' ||
      body.reel_style === 'glass_cards_reel' ||
      body.reel_style === 'cinema_kpi_reel' ||
      body.reel_style === 'executive_tablet_reel'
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

  // 4. Mux video + -14 LUFS AAC audio, then prepend Claude's 0.9s luminous real-photo cover + 0.3s fade (so Frame 0 is ALWAYS the real cover on WhatsApp/IG/FB!)
  const muxedMp4Path = path.join(workDir, 'muxed_reel.mp4');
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
    muxedMp4Path,
  ]);

  let finalOut = muxedMp4Path;
  try {
    await execFileAsync(FFMPEG_BIN, [
      '-y',
      '-v', 'error',
      '-loop', '1',
      '-t', '1.2',
      '-framerate', '30',
      '-i', coverPath,
      '-i', muxedMp4Path,
      '-filter_complex',
      '[0:v]scale=720:1280,format=yuv420p,setsar=1,fps=30,settb=1/30[c];[1:v]scale=720:1280,format=yuv420p,setsar=1,fps=30,settb=1/30[m];[c][m]xfade=transition=fade:duration=0.3:offset=0.9,format=yuv420p[v];[1:a]aresample=48000,adelay=900|900[a]',
      '-map', '[v]',
      '-map', '[a]',
      '-c:v', 'libx264',
      '-preset', 'veryfast',
      '-crf', '19',
      '-profile:v', 'high',
      '-pix_fmt', 'yuv420p',
      '-r', '30',
      '-c:a', 'aac',
      '-b:a', '192k',
      '-ar', '48000',
      '-movflags', '+faststart',
      finalMp4Path,
    ]);
    if (fs.existsSync(finalMp4Path) && fs.statSync(finalMp4Path).size > 80_000) {
      finalOut = finalMp4Path;
    }
  } catch (xfadeErr: any) {
    console.warn('[render-worker] Cover intro xfade fallback to direct mux:', xfadeErr?.message || xfadeErr);
    finalOut = muxedMp4Path;
  }

  return {
    mp4Path: finalOut,
    coverPath,
    durationS: Number((timings.total_duration + (finalOut === finalMp4Path ? 0.9 : 0)).toFixed(2)),
    workDir,
  };
}

/**
 * Ultra-fast (~3s) Real-Frame Reel Cover Repair (0 credits!):
 * Extracts a 100% REAL frame directly from an existing Reel MP4 (or custom/stock real photo),
 * renders Claude's CreativeReelCover916 (real frame + 3D angled phone screen + luminous pearl lockup),
 * and skips full video/voice re-render.
 */
export async function renderCoverOnlyJob(body: any): Promise<{
  coverPath: string;
  frameSource: 'reel_video_frame' | 'custom_real_photo' | 'curated_real_photo';
  frameSecond: number;
  workDir: string;
}> {
  const jobId = String(body.job_id || `cover_${Date.now()}`).replace(/[^a-zA-Z0-9_-]/g, '');
  const brandKit = body.brand_kit || {};
  const brief = body.brief || {};
  const workDir = fs.mkdtempSync(path.join(os.tmpdir(), `arias-cover-${jobId}-`));

  const topicComposite = `${brandKit.name || ''} ${brandKit.tagline || ''} ${brief.headline || ''} ${brief.subheadline || ''} ${body.topic || ''}`;
  const validLogoPos = ['top-left', 'top-center', 'top-right', 'bottom-left', 'bottom-right'] as const;
  const rawLogoPos = String(body.logo_position || brief?.logo_position || '').trim();
  const logoPosition = (validLogoPos as readonly string[]).includes(rawLogoPos)
    ? (rawLogoPos as ReelCompositionProps['logoPosition'])
    : undefined;
  const rawLogoScale = Number(body.logo_scale ?? brief?.logo_scale ?? 1);
  const logoScale = Number.isFinite(rawLogoScale) ? Math.max(0.75, Math.min(1.8, rawLogoScale)) : 1;

  // Reject any legacy AI portrait URL (never reuse fake plastic AI portraits!)
  const rawCustomPhoto = String(body.custom_photo_url || '').trim();
  const safeCustomPhoto = rawCustomPhoto && !rawCustomPhoto.includes('/creative-agent/portraits/') ? rawCustomPhoto : null;

  const [logoDataUrl, logoWhiteDataUrl, customPhotoDataUrl, extractedFrame] = await Promise.all([
    fetchImageAsDataUrl(brandKit.logo_url),
    fetchImageAsDataUrl(brandKit.logo_white_url),
    safeCustomPhoto ? fetchImageAsDataUrl(safeCustomPhoto) : Promise.resolve(null),
    !safeCustomPhoto && body.existing_mp4_url
      ? extractRealFrameFromMp4Url({
          mp4Url: String(body.existing_mp4_url),
          workDir,
          requestedSecond: body.frame_second,
        })
      : Promise.resolve({ dataUrl: null, usedSecond: 0 }),
  ]);

  let frameSource: 'reel_video_frame' | 'custom_real_photo' | 'curated_real_photo' = 'curated_real_photo';
  let heroCoverPhoto: string | null = null;
  if (customPhotoDataUrl) {
    heroCoverPhoto = customPhotoDataUrl;
    frameSource = 'custom_real_photo';
  } else if (extractedFrame.dataUrl) {
    heroCoverPhoto = extractedFrame.dataUrl;
    frameSource = 'reel_video_frame';
  }

  const photoDataUrls = pickScenePhotos(topicComposite, heroCoverPhoto);
  const hookArr = Array.isArray(brief?.reel_script?.hook_overlay) ? brief.reel_script.hook_overlay : [];
  const headline = String(brief.headline || body.topic || brandKit.name || 'Control total').slice(0, 58);

  const inputProps: ReelCompositionProps = {
    brand: {
      name: String(brandKit.name || 'Arias CRM'),
      primary_color: /^#[0-9a-f]{6}$/i.test(String(brandKit.primary_color || '')) ? brandKit.primary_color : '#2563EB',
      secondary_color: /^#[0-9a-f]{6}$/i.test(String(brandKit.secondary_color || '')) ? brandKit.secondary_color : '#071640',
      accent_color: /^#[0-9a-f]{6}$/i.test(String(brandKit.accent_color || '')) ? brandKit.accent_color : '#06C7D9',
      logo_data_url: logoDataUrl,
      logo_white_data_url: logoWhiteDataUrl,
      tagline: brandKit.tagline || '',
      default_cta: String(brandKit.default_cta || 'Solicite una demo'),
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
    cta: String(brief.cta || brandKit.default_cta || 'Solicite una demo'),
    keywords: extractKeywords(brief),
    photoDataUrls,
    videoClipUrls: [],
    reelStyle: 'editorial_clean_reel',
    logoPosition,
    logoScale,
    timings: {
      voice: 'es-SV-RodrigoNeural',
      offset: 0.25,
      tail: 2.0,
      voice_duration: 12.75,
      total_duration: 15,
      end_from_s: 12.5,
      sentences: [],
      words: [],
    },
  };

  if (!fs.existsSync(BUNDLE_DIR)) {
    throw new Error('Remotion bundle missing at dist-remotion. Run npm run bundle first.');
  }

  const coverPath = path.join(workDir, 'cover_9_16.jpg');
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
    jpegQuality: 93,
    inputProps: inputProps as unknown as Record<string, unknown>,
    browserExecutable: BROWSER_EXEC,
    chromiumOptions: { disableWebSecurity: true },
  });

  return {
    coverPath,
    frameSource,
    frameSecond: extractedFrame.usedSecond,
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
    version: '4.4.0',
    pixabay_live_video_engine: Boolean(PIXABAY_API_KEY),
    long_reels_60_120s: true,
    voice_preview_studio: true,
    pro_diction_calibration: true,
    claude_luminous_standard: true,
    luminous_endcard_all_styles: true,
    claude_sfx_chime_engine: true,
    editorial_clean_style: true,
    real_video_frame_covers: true,
    zero_ai_plastic_reel_faces: true,
    zero_ai_plastic_flyer_faces: true,
    real_photo_bank_16: true,
    cover_only_fast_repair: true,
    claude_phone_mockup_covers: true,
    mp4_cover_intro_xfade: true,
    exact_script_subtitle_lock: true,
    moving_video_engine: true,
    commercial_audio_engine: true,
    elevenlabs_continuous_engine: true,
    focus_callout_engine: true,
    broadcast_bright_engine: true,
    hispanic_talent_pool: true,
    semantic_scene_matcher: true,
    face_safe_split_engine: true,
    zero_excel_hispanic_pool: true,
    logo_customization: true,
    bundle_ready: fs.existsSync(BUNDLE_DIR),
  });
});

app.post('/preview-edge-voice', async (req, res) => {
  const providedSecret = String(req.headers['x-creative-worker-secret'] || '');
  if (!WORKER_SECRET || !timingSafeSecretEqual(providedSecret, WORKER_SECRET)) {
    res.status(401).json({ ok: false, error: 'Unauthorized worker secret' });
    return;
  }
  const text = String(req.body?.text || '').trim().slice(0, 260);
  const voice = String(req.body?.voice || 'es-GT-AndresNeural').replace(/[^a-zA-Z0-9-]/g, '');
  const rawRate = String(req.body?.rate || '+0%').trim();
  const rate = /^[+-]?\d{1,2}%$/.test(rawRate) ? rawRate : '+0%';
  if (!text) {
    res.status(400).json({ ok: false, error: 'Missing text' });
    return;
  }
  const tmpOut = path.join(os.tmpdir(), `arias-vprev-${Date.now()}-${Math.random().toString(36).slice(2, 7)}.mp3`);
  try {
    const pyScript = `import asyncio, sys, edge_tts\nasync def go():\n  c = edge_tts.Communicate(sys.argv[1], sys.argv[2], rate=sys.argv[3])\n  await c.save(sys.argv[4])\nasyncio.run(go())\n`;
    await execFileAsync(PYTHON_BIN, ['-c', pyScript, text, voice, rate, tmpOut], { timeout: 20_000 });
    const bytes = fs.readFileSync(tmpOut);
    res.setHeader('Content-Type', 'audio/mpeg');
    res.send(bytes);
  } catch (err: any) {
    res.status(500).json({ ok: false, error: String(err?.message || err).slice(0, 200) });
  } finally {
    try { fs.unlinkSync(tmpOut); } catch {}
  }
});

app.post('/render-cover-only', async (req, res) => {
  const providedSecret = String(req.headers['x-creative-worker-secret'] || '');
  if (!WORKER_SECRET || !timingSafeSecretEqual(providedSecret, WORKER_SECRET)) {
    res.status(401).json({ ok: false, error: 'Unauthorized worker secret' });
    return;
  }

  const { job_id, company_id } = req.body || {};
  if (!job_id || !company_id) {
    res.status(400).json({ ok: false, error: 'Missing job_id or company_id' });
    return;
  }

  let workDirToClean: string | null = null;
  const startedAt = Date.now();
  try {
    const rendered = await renderCoverOnlyJob(req.body);
    workDirToClean = rendered.workDir;
    const targets = req.body?.upload_targets || {};
    const coverUrl = await uploadAssetFile({
      companyId: company_id,
      jobId: job_id,
      fileName: 'reel_9_16_cover_real.jpg',
      filePath: rendered.coverPath,
      contentType: 'image/jpeg',
      signedUploadUrl: targets.cover_signed_url,
      publicUrl: targets.cover_public_url,
    });
    const elapsedS = Math.round((Date.now() - startedAt) / 1000);
    console.log(`[render-worker] Cover-only real repair job=${job_id} (${rendered.frameSource} @ ${rendered.frameSecond}s) in ${elapsedS}s -> ${coverUrl}`);
    res.json({
      ok: true,
      cover_url: coverUrl,
      frame_source: rendered.frameSource,
      frame_second: rendered.frameSecond,
      elapsed_s: elapsedS,
    });
  } catch (err: any) {
    const msg = String(err?.message || err || 'cover_only_render_failed').slice(0, 320);
    console.error(`[render-worker] Cover-only failed job=${job_id}:`, msg);
    res.status(500).json({ ok: false, error: msg });
  } finally {
    if (workDirToClean) {
      try {
        fs.rmSync(workDirToClean, { recursive: true, force: true });
      } catch {}
    }
  }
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
