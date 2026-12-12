import crypto from 'node:crypto';
import { execFile } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import express from 'express';
import { renderMedia, renderStill, selectComposition } from '@remotion/renderer';
import type { NarrationTimings, ReelCompositionProps, ReelWorkflowDemoProps } from './remotion/types';

const execFileAsync = promisify(execFile);
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');
const BUNDLE_DIR = path.join(ROOT_DIR, 'dist-remotion');
const STOCK_DIR = path.join(ROOT_DIR, 'assets', 'stock');
const BRAND_LOGOS_DIR = path.join(ROOT_DIR, 'assets', 'brand-logos');
const AUDIO_SCRIPT = path.join(ROOT_DIR, 'tools', 'build_audio.py');
const SNAP_ZONES_SCRIPT = path.join(ROOT_DIR, 'tools', 'snap_ui_zones.py');
const VALIDATE_REEL_SCRIPT = path.join(ROOT_DIR, 'tools', 'validate_reel.py');

const PORT = Number(process.env.PORT || 8080);
const WORKER_SECRET = String(process.env.CREATIVE_RENDER_WORKER_SECRET || '').trim();
const PIXABAY_API_KEY = String(process.env.PIXABAY_API_KEY || '').trim();
const PEXELS_API_KEY = String(process.env.PEXELS_API_KEY || '').trim();
const OPENAI_API_KEY = String(process.env.OPENAI_API_KEY || '').trim();
const SUPABASE_URL = String(process.env.SUPABASE_URL || '').trim().replace(/\/$/, '');
const SUPABASE_SERVICE_ROLE_KEY = String(process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim();
const MAX_VISION_CANDIDATES_PER_SCENE = 5;

export interface WorkerVisionCostAudit {
  max_candidates_per_scene: number;
  candidates_evaluated: number;
  cache_hits: number;
  api_calls: number;
  approved_count: number;
  rejected_count: number;
  estimated_cost_usd: number;
  qa_sheet_calls?: number;
  qa_sheet_cost_usd?: number;
  rejected_samples: Array<{ clip_key: string; reason_es: string }>;
}

const workerVisionMemCache = new Map<string, { approved: boolean; reason_es: string }>();
const PYTHON_BIN = process.env.PYTHON_BIN || (process.platform === 'win32' ? 'python' : 'python3');
const FFMPEG_BIN = process.env.FFMPEG_PATH || 'ffmpeg';
const BROWSER_EXEC = process.env.REMOTION_BROWSER_EXECUTABLE || process.env.PUPPETEER_EXECUTABLE_PATH || undefined;

const STOCK_BANK = [
  { file: 'executive.jpg', category: 'business', keywords: ['erp', 'crm', 'control', 'indicador', 'dashboard', 'gerente', 'empresa'] },
  { file: 'pos_retail.jpg', category: 'business', keywords: ['pos', 'punto de venta', 'caja', 'tienda', 'mostrador', 'cobro', 'venta'] },
  { file: 'warehouse.jpg', category: 'business', keywords: ['bodega', 'inventario', 'ferreter', 'compra', 'stock', 'almacen'] },
  { file: 'accounting.jpg', category: 'business', keywords: ['factura', 'facturacion', 'contab', 'impuesto', 'iva', 'fiscal', 'finanzas'] },
  { file: 'pharmacy.jpg', category: 'business', keywords: ['farmacia', 'clinica', 'medic', 'salud', 'lote'] },
  { file: 'restaurant.jpg', category: 'business', keywords: ['restaurante', 'cafe', 'café', 'mesa', 'cocina', 'comida'] },
  { file: 'multibranch.jpg', category: 'business', keywords: ['sucursal', 'multisucursal', 'tiendas', 'traslado', 'cadena', 'equipo'] },
  { file: 'sales_team.jpg', category: 'business', keywords: ['comision', 'vendedor', 'cobrar', 'cartera', 'credito', 'ventas'] },
  { file: 'marketing_agency.jpg', category: 'business', keywords: ['marketing', 'agencia', 'meta', 'anuncios', 'planning', 'redes'] },
  { file: 'church_pastor.jpg', category: 'church', keywords: ['iglesia', 'pastor', 'ministerio', 'culto', 'visitantes', 'bienvenida'] },
  { file: 'church_kids.jpg', category: 'church', keywords: ['iglesia', 'ninos', 'niños', 'infantil', 'maestra', 'escuela', 'registro'] },
  { file: 'church_families.jpg', category: 'church', keywords: ['iglesia', 'familias', 'comunidad', 'eventos', 'domingo'] },
  { file: 'church_worship.jpg', category: 'church', keywords: ['iglesia', 'alabanza', 'adoracion', 'culto', 'oracion'] },
  { file: 'church_community.jpg', category: 'church', keywords: ['iglesia', 'comunidad', 'miembros', 'cuidado', 'ofrendas'] },
  { file: 'church_sanctuary.jpg', category: 'church', keywords: ['iglesia', 'templo', 'santuario', 'parroquia', 'asistencia'] },
  { file: 'church_children_park.jpg', category: 'church', keywords: ['iglesia', 'tranquilidad', 'hijos', 'padres', 'seguridad'] },
];

export type SceneActionIntent =
  | 'checking_phone'
  | 'office_desk_work'
  | 'warehouse_logistics'
  | 'retail_pos'
  | 'product_screen_demo'
  | 'team_planning'
  | 'customer_service_care'
  | 'field_technical'
  | 'education_training'
  | 'real_estate_property'
  | 'warm_outcome'
  | 'inventory_system_demo';

// Visually-audited semantic bright clip catalog (100% inspected via contact sheets — ZERO dark rooms, ZERO unrelated footage!)
interface AuditedClipEntry {
  url: string;
  industries: string[];
  actions: SceneActionIntent[];
  semantics: string[];
  latam: boolean;
  heroOpener?: boolean;
}

const AUDITED_BRIGHT_CLIP_CATALOG: AuditedClipEntry[] = [
  // Pure sunlit Hispanic / LATAM bright office, smartphone/WhatsApp, marketing agency, dashboards, retail & warehouse clips
  // (308 Excel spreadsheet permanently purged; non-Hispanic clips 24213/32833/15901/42666 strictly excluded from latam!)
  {
    url: 'https://assets.mixkit.co/videos/261/261-720.mp4',
    industries: ['business', 'accounting', 'consulting', 'warehouse', 'retail', 'church', 'health'],
    actions: ['team_planning', 'inventory_system_demo', 'warm_outcome'],
    semantics: ['equipo', 'voluntarios', 'turnos', 'coordinar', 'coordinando', 'asignar', 'asignando', 'servir', 'sirve', 'lideres', 'ministerio', 'iglesia', 'domingo', 'empresario', 'negocio', 'empresa', 'control', 'plataforma', 'crm', 'erp', 'solucion', 'crecimiento', 'clientes', 'reunion', 'comunidad', 'familia', 'laptop', 'agencia', 'lean', 'consultor'],
    latam: true,
    heroOpener: true,
  },
  {
    url: 'https://assets.mixkit.co/videos/42648/42648-720.mp4',
    industries: ['accounting', 'business', 'consulting'],
    actions: ['office_desk_work', 'product_screen_demo', 'inventory_system_demo', 'team_planning'],
    semantics: ['cobros', 'cobro', 'cobrar', 'efectivo', 'liquidez', 'flujo', 'finanzas', 'financiero', 'indicadores', 'graficas', 'reportes', 'ventas', 'dashboard', 'tablero', 'resultados', 'dinero', 'ingresos', 'pagan', 'saldo', 'cartera', 'contabilidad', 'contador', 'contadores', 'multiempresa', 'factura', 'erp', 'presupuesto', 'ahorro', 'meta', 'capi', 'roi', 'costo', 'lean', 'procesos'],
    latam: true,
    heroOpener: true,
  },
  {
    url: 'https://assets.mixkit.co/videos/14669/14669-720.mp4',
    industries: ['business', 'consulting', 'retail', 'health', 'restaurant', 'church'],
    actions: ['checking_phone', 'customer_service_care'],
    semantics: ['whatsapp', 'mensajes', 'chat', 'celular', 'telefono', 'movil', 'sabado', 'noche', 'pastor', 'confirmar', 'leads', 'prospectos', 'atencion', '24/7', 'respuesta', 'reels', 'redes', 'social', 'meta', 'anuncios', 'crm', 'clientes', 'voluntarios', 'turnos'],
    latam: true,
    heroOpener: true,
  },
  {
    url: 'https://assets.mixkit.co/videos/8813/8813-720.mp4',
    industries: ['business', 'consulting', 'retail'],
    actions: ['team_planning'],
    semantics: ['planning', 'social', 'calendario', 'agencia', 'marketing', 'estrategia', 'campanas', 'creativos', 'flyers', 'reels', 'meta', 'anuncios', 'equipo', 'planificar', 'ideas', 'publicar', 'lean', 'voluntarios', 'turnos', 'coordinar'],
    latam: true,
    heroOpener: true,
  },
  {
    url: 'https://assets.mixkit.co/videos/42645/42645-720.mp4',
    industries: ['accounting', 'business', 'consulting', 'legal', 'real_estate'],
    actions: ['office_desk_work', 'product_screen_demo', 'inventory_system_demo'],
    semantics: ['oficina', 'sistema', 'software', 'plataforma', 'gestion', 'gestionar', 'administrar', 'cuentas', 'clientes', 'computadora', 'facturacion', 'contabilidad', 'contador', 'contadores', 'registros', 'multiempresa', 'abogado', 'tiempo', 'procesos', 'errores', 'orden', 'crm', 'erp', 'lean', 'automatizacion'],
    latam: true,
    heroOpener: true,
  },
  {
    url: 'https://assets.mixkit.co/videos/48503/48503-720.mp4',
    industries: ['business', 'consulting', 'accounting', 'legal', 'retail'],
    actions: ['office_desk_work', 'product_screen_demo', 'inventory_system_demo'],
    semantics: ['plataforma', 'software', 'crm', 'erp', 'capi', 'automatico', 'automatizar', 'control', 'rapido', 'sistema', 'computadora', 'trabajo', 'digital', 'marketing', 'datos', 'contador', 'contabilidad', 'panel', 'flujos'],
    latam: true,
  },
  {
    url: 'https://assets.mixkit.co/videos/42652/42652-720.mp4',
    industries: ['business', 'consulting', 'retail', 'accounting', 'legal'],
    actions: ['office_desk_work', 'product_screen_demo', 'inventory_system_demo', 'customer_service_care'],
    semantics: ['rapido', 'agil', 'automatizar', 'digital', 'computadora', 'laptop', 'plataforma', 'sistema', 'oficina', 'facturacion', 'crm', 'clientes', 'mensajes', 'flyers', 'creativos', 'publicar', 'contador', 'contable', 'turnos', 'confirmaciones'],
    latam: true,
  },
  {
    url: 'https://assets.mixkit.co/videos/33031/33031-720.mp4',
    industries: ['business', 'consulting', 'retail', 'accounting', 'warehouse'],
    actions: ['warm_outcome', 'team_planning'],
    semantics: ['exito', 'ventas', 'crecimiento', 'resultados', 'ahorro', 'ganancias', 'roi', 'feliz', 'demo', 'demostracion', 'empresario', 'logro', 'cerrar', 'clientes', 'equipo', 'liderazgo'],
    latam: true,
  },
  {
    url: 'https://assets.mixkit.co/videos/46685/46685-720.mp4',
    industries: ['business', 'consulting', 'accounting'],
    actions: ['inventory_system_demo', 'office_desk_work'],
    semantics: ['presupuesto', 'ahorro', 'costos', 'rendimiento', 'metricas', 'reportes', 'capi', 'roi', 'meta', 'graficas', 'analitica', 'resultados', 'finanzas'],
    latam: true,
  },
  {
    url: 'https://assets.mixkit.co/videos/4809/4809-720.mp4',
    industries: ['business', 'consulting', 'accounting', 'warehouse'],
    actions: ['team_planning', 'inventory_system_demo'],
    semantics: ['equipo', 'decisiones', 'estrategia', 'reportes', 'graficas', 'planificar', 'reunion', 'oficina', 'resultados', 'empresa', 'crecimiento', 'control', 'orden', 'gestion', 'lotes', 'lotificadora', 'ventas', 'administracion', 'cierre'],
    latam: true,
  },
  {
    url: 'https://assets.mixkit.co/videos/21247/21247-720.mp4',
    industries: ['business', 'accounting', 'warehouse'],
    actions: ['team_planning'],
    semantics: ['equipo', 'planificar', 'colaboracion', 'reunion', 'oficina', 'empresa', 'solucion', 'clientes', 'estrategia', 'proyectos', 'crm', 'demo', 'agencia'],
    latam: false,
    heroOpener: true,
  },
  {
    url: 'https://assets.mixkit.co/videos/47416/47416-720.mp4',
    industries: ['accounting'],
    actions: ['office_desk_work', 'product_screen_demo', 'inventory_system_demo'],
    semantics: ['cobros', 'cobranza', 'cuentas', 'calculadora', 'finanzas', 'contabilidad', 'contador', 'contadores', 'registros', 'multiempresa', 'impuestos', 'iva', 'factura', 'efectivo', 'liquidez', 'pagos', 'saldo', 'cierre', 'cuotas', 'mora'],
    latam: true,
  },
  {
    url: 'https://assets.mixkit.co/videos/15914/15914-720.mp4',
    industries: ['retail', 'restaurant', 'business', 'accounting', 'warehouse'],
    actions: ['customer_service_care'],
    semantics: ['cobro', 'cobros', 'cobrar', 'pago', 'pagos', 'pagar', 'tarjeta', 'caja', 'mostrador', 'cliente', 'liquidez', 'efectivo'],
    latam: true,
  },
  {
    url: 'https://assets.mixkit.co/videos/49381/49381-720.mp4',
    industries: ['retail', 'business', 'restaurant', 'warehouse', 'accounting'],
    actions: ['inventory_system_demo', 'customer_service_care'],
    semantics: ['tienda', 'negocio', 'comercio', 'productos', 'producto', 'stock', 'inventario', 'existencia', 'boutique', 'sucursal', 'ventas', 'vendio', 'punto de venta', 'mostrador', 'emprendedora'],
    latam: true,
    heroOpener: true,
  },
  {
    url: 'https://assets.mixkit.co/videos/49349/49349-720.mp4',
    industries: ['retail', 'warehouse'],
    actions: ['customer_service_care', 'inventory_system_demo'],
    semantics: ['supermercado', 'tienda', 'comercio', 'productos', 'clientes', 'retail', 'compras', 'sucursal', 'existencia'],
    latam: true,
  },
  {
    url: 'https://assets.mixkit.co/videos/15901/15901-720.mp4',
    industries: ['retail', 'business'],
    actions: ['customer_service_care', 'inventory_system_demo'],
    semantics: ['tienda', 'caja', 'cliente', 'venta', 'ventas', 'entrega', 'mostrador', 'comercio', 'servicio', 'pos'],
    latam: false,
  },
  {
    url: 'https://assets.mixkit.co/videos/49382/49382-720.mp4',
    industries: ['retail'],
    actions: ['customer_service_care'],
    semantics: ['tienda', 'comercio', 'sucursal', 'clientes', 'moda', 'boutique', 'negocio'],
    latam: true,
  },
  {
    url: 'https://assets.mixkit.co/videos/24213/24213-720.mp4',
    industries: ['business', 'health', 'retail'],
    actions: ['customer_service_care'],
    semantics: ['atencion', 'clientes', 'soporte', 'llamadas', 'seguimiento', 'servicio', 'crm'],
    latam: false,
  },
  {
    url: 'https://assets.mixkit.co/videos/32833/32833-720.mp4',
    industries: ['business', 'warehouse', 'retail'],
    actions: ['warm_outcome', 'team_planning'],
    semantics: ['equipo', 'exito', 'crecimiento', 'empresa', 'clientes', 'colaboracion'],
    latam: false,
  },
  {
    url: 'https://assets.mixkit.co/videos/4705/4705-720.mp4',
    industries: ['warehouse', 'retail'],
    actions: ['warehouse_logistics', 'inventory_system_demo'],
    semantics: ['bodega', 'inventario', 'stock', 'existencias', 'existencia', 'almacen', 'ferreteria', 'compras', 'mercaderia', 'despacho', 'productos', 'sucursal'],
    latam: true,
    heroOpener: true,
  },
  {
    url: 'https://assets.mixkit.co/videos/42137/42137-720.mp4',
    industries: ['warehouse', 'retail'],
    actions: ['warehouse_logistics', 'inventory_system_demo'],
    semantics: ['bodega', 'despacho', 'envios', 'empaque', 'paquete', 'logistica', 'pedidos', 'entregas', 'inventario', 'existencia', 'distribucion'],
    latam: true,
  },
  {
    url: 'https://assets.mixkit.co/videos/796/796-720.mp4',
    industries: ['restaurant'],
    actions: ['customer_service_care', 'warm_outcome'],
    semantics: ['cafe', 'cafeteria', 'restaurante', 'barista', 'bebida', 'mesa', 'cocina', 'comida'],
    latam: true,
    heroOpener: true,
  },
  {
    url: 'https://assets.mixkit.co/videos/3574/3574-720.mp4',
    industries: ['restaurant'],
    actions: ['customer_service_care'],
    semantics: ['cafe', 'cafeteria', 'restaurante', 'barista', 'servicio', 'comida'],
    latam: true,
  },
  {
    url: 'https://assets.mixkit.co/videos/810/810-720.mp4',
    industries: ['restaurant'],
    actions: ['customer_service_care'],
    semantics: ['cafe', 'cafeteria', 'restaurante', 'barista', 'taza'],
    latam: true,
  },
  {
    url: 'https://assets.mixkit.co/videos/5407/5407-720.mp4',
    industries: ['health', 'retail'],
    actions: ['customer_service_care', 'inventory_system_demo'],
    semantics: ['farmacia', 'clinica', 'salud', 'caja', 'pos', 'mostrador', 'medicamentos', 'receta', 'atencion'],
    latam: true,
  },
  {
    url: 'https://assets.mixkit.co/videos/5433/5433-720.mp4',
    industries: ['health'],
    actions: ['customer_service_care'],
    semantics: ['farmacia', 'clinica', 'salud', 'paciente', 'medicamentos', 'atencion'],
    latam: true,
  },
  {
    url: 'https://assets.mixkit.co/videos/39480/39480-720.mp4',
    industries: ['health'],
    actions: ['customer_service_care', 'warm_outcome'],
    semantics: ['doctor', 'medico', 'clinica', 'hospital', 'salud', 'paciente', 'citas', 'dental'],
    latam: true,
    heroOpener: true,
  },
  // Church / Ministry sunlit clips ONLY matched when industry is strictly 'church' (NEVER leaked to business/finance!)
  // Visually audited sunlit children, families, Hispanic classroom teacher, joyful community, prayer & church facade
  {
    url: 'https://assets.mixkit.co/videos/48169/48169-720.mp4',
    industries: ['church'],
    actions: ['warm_outcome', 'customer_service_care'],
    semantics: ['ninos', 'hijos', 'infantil', 'familias', 'tranquilidad', 'cuidado', 'seguridad', 'iglesia', 'alegres', 'felices'],
    latam: true,
    heroOpener: true,
  },
  {
    url: 'https://assets.mixkit.co/videos/36046/36046-720.mp4',
    industries: ['church'],
    actions: ['team_planning', 'customer_service_care'],
    semantics: ['ninos', 'infantil', 'registro', 'registrar', 'maestra', 'escuela', 'seguridad', 'ministerio', 'organizar', 'digitalice', 'cuidado', 'voluntarios', 'turnos', 'asignar', 'servir', 'coordinacion', 'iglesia'],
    latam: true,
    heroOpener: true,
  },
  {
    url: 'https://assets.mixkit.co/videos/23095/23095-720.mp4',
    industries: ['church'],
    actions: ['team_planning', 'warm_outcome'],
    semantics: ['familias', 'comunidad', 'reunidos', 'alegres', 'congregacion', 'visitantes', 'bienvenida', 'eventos', 'domingo', 'equipo', 'voluntarios', 'servir', 'iglesia'],
    latam: true,
    heroOpener: true,
  },
  {
    url: 'https://assets.mixkit.co/videos/33784/33784-720.mp4',
    industries: ['church'],
    actions: ['warm_outcome'],
    semantics: ['familia', 'familias', 'hijos', 'ninos', 'padres', 'tranquilidad', 'cuidado', 'felices', 'bienvenida', 'iglesia'],
    latam: true,
  },
  {
    url: 'https://assets.mixkit.co/videos/24119/24119-720.mp4',
    industries: ['church'],
    actions: ['warm_outcome'],
    semantics: ['oracion', 'orar', 'familias', 'congregacion', 'pastor', 'acompanamiento', 'cuidado', 'fe', 'iglesia'],
    latam: true,
  },
  {
    url: 'https://assets.mixkit.co/videos/33729/33729-720.mp4',
    industries: ['church'],
    actions: ['warm_outcome'],
    semantics: ['familia', 'familias', 'hijos', 'tranquilidad', 'acompanamiento', 'domingo', 'regresar', 'iglesia'],
    latam: true,
  },
  {
    url: 'https://assets.mixkit.co/videos/20845/20845-720.mp4',
    industries: ['church'],
    actions: ['warm_outcome'],
    semantics: ['fachada', 'templo', 'catedral', 'arquitectura'],
    latam: true,
  },
  {
    url: 'https://assets.mixkit.co/videos/46785/46785-720.mp4',
    industries: ['church'],
    actions: ['warm_outcome'],
    semantics: ['iglesia', 'ministerio', 'culto', 'pastor', 'congregacion', 'templo', 'esperanza'],
    latam: true,
  },
  // Bright international additions (used when user selects "Mixto")
  {
    url: 'https://assets.mixkit.co/videos/48714/48714-720.mp4',
    industries: ['retail', 'business'],
    actions: ['customer_service_care', 'inventory_system_demo'],
    semantics: ['tienda', 'comercio', 'ventas', 'cliente', 'negocio'],
    latam: false,
    heroOpener: true,
  },
  {
    url: 'https://assets.mixkit.co/videos/46750/46750-720.mp4',
    industries: ['business', 'accounting'],
    actions: ['team_planning'],
    semantics: ['reunion', 'equipo', 'presentacion', 'graficas', 'directivos', 'empresa'],
    latam: false,
  },
  {
    url: 'https://assets.mixkit.co/videos/21225/21225-720.mp4',
    industries: ['business', 'accounting'],
    actions: ['team_planning'],
    semantics: ['estrategia', 'planificar', 'equipo', 'oficina', 'ideas', 'empresa'],
    latam: false,
  },
];

// Keep named industry pools derived cleanly from the audited catalog for fallback & test compatibility
const VERIFIED_HISPANIC_VIDEO_POOL: Record<string, string[]> = {
  church: AUDITED_BRIGHT_CLIP_CATALOG.filter((c) => c.industries.includes('church') && c.latam).map((c) => c.url),
  consulting: AUDITED_BRIGHT_CLIP_CATALOG.filter((c) => c.industries.includes('consulting') && c.latam).map((c) => c.url),
  health: AUDITED_BRIGHT_CLIP_CATALOG.filter((c) => c.industries.includes('health') && c.latam).map((c) => c.url),
  dental: AUDITED_BRIGHT_CLIP_CATALOG.filter((c) => (c.industries.includes('health') || c.industries.includes('business')) && c.latam).map((c) => c.url),
  restaurant: AUDITED_BRIGHT_CLIP_CATALOG.filter((c) => c.industries.includes('restaurant') && c.latam).map((c) => c.url),
  warehouse: AUDITED_BRIGHT_CLIP_CATALOG.filter((c) => c.industries.includes('warehouse') && c.latam).map((c) => c.url),
  retail: AUDITED_BRIGHT_CLIP_CATALOG.filter((c) => c.industries.includes('retail') && c.latam).map((c) => c.url),
  accounting: AUDITED_BRIGHT_CLIP_CATALOG.filter((c) => c.industries.includes('accounting') && c.latam).map((c) => c.url),
  business: AUDITED_BRIGHT_CLIP_CATALOG.filter((c) => c.industries.includes('business') && c.latam).map((c) => c.url),
};

const VERIFIED_COMMERCIAL_VIDEO_POOL: Record<string, string[]> = {
  church: AUDITED_BRIGHT_CLIP_CATALOG.filter((c) => c.industries.includes('church')).map((c) => c.url),
  consulting: AUDITED_BRIGHT_CLIP_CATALOG.filter((c) => c.industries.includes('consulting')).map((c) => c.url),
  health: AUDITED_BRIGHT_CLIP_CATALOG.filter((c) => c.industries.includes('health')).map((c) => c.url),
  dental: AUDITED_BRIGHT_CLIP_CATALOG.filter((c) => c.industries.includes('health') || c.industries.includes('business')).map((c) => c.url),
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
      headers: { 'User-Agent': 'Mozilla/5.0 (compatible; CreativeRenderWorker/2.3)' },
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

const WORKER_NEGATIVE_CLAUSE_RX =
  /\b(?:evitar|evite|evita|no\s+mostrar|no\s+incluir|no\s+mencionar|no\s+usar|no\s+utilizar|no\s+poner|no\s+pongas|no\s+quiero|nada\s+de|prohibido|nunca\s+(?:mostrar|usar|incluir)|sin\s+(?:mostrar|usar|incluir|excel|hojas?|papel(?:es)?|animales?|cafe|tazas?|cliches?|religios[oa]s?|pastores?|iglesias?|templos?|pulpitos?|escenas?\s+vacias?)|avoid|do\s+not\s+show|never\s+show|without)\b(?:[^\n.;]|\.\d)*/gi;

const WORKER_RELIGIOUS_BAN_SET = new Set([
  'church', 'pastor', 'pastores', 'iglesia', 'iglesias', 'temple', 'templo', 'templos',
  'pulpit', 'pulpito', 'pulpitos', 'sermon', 'predica', 'predicas', 'religious', 'religioso',
  'religiosos', 'religiosa', 'religiosas', 'congregation', 'congregacion', 'congregaciones',
  'chapel', 'worship', 'liturgy', 'liturgico', 'liturgica', 'hermanos', 'culto', 'cultos',
]);

function hasReligiousVisualBanWorker(avoidTerms?: string[] | null): boolean {
  if (!Array.isArray(avoidTerms) || avoidTerms.length === 0) return false;
  return avoidTerms.some((t) => WORKER_RELIGIOUS_BAN_SET.has(String(t || '').toLowerCase().trim()));
}

function resolveEffectiveVisualIndustryWorker(industry: string, avoidTerms?: string[] | null): string {
  const ind = String(industry || 'business').toLowerCase().trim() || 'business';
  if (ind === 'church' && hasReligiousVisualBanWorker(avoidTerms)) return 'business';
  return ind;
}

function stripNegativeClausesWorker(raw: string): string {
  return String(raw || '')
    .split(/(?<=[.!?\n;])\s+|\n+/)
    .map((s) => s.replace(WORKER_NEGATIVE_CLAUSE_RX, ' ').replace(/\s{2,}/g, ' ').trim())
    .filter(Boolean)
    .join(' ');
}

function sanitizeStockQueryAgainstAvoidWorker(
  rawQuery: string,
  avoidTerms: string[] = [],
  visualIndustry = 'business',
  brandVisualKeywords?: string[] | null,
): string {
  const avoidSet = new Set(
    (avoidTerms || [])
      .map((t) => String(t || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim())
      .filter((t) => t.length >= 3),
  );
  const banRel = hasReligiousVisualBanWorker(avoidTerms);
  const isBanned = (w: string): boolean => {
    const t = w.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
    if (!t) return true;
    if (avoidSet.has(t)) return true;
    if (t.endsWith('s') && t.length >= 4 && avoidSet.has(t.slice(0, -1))) return true;
    if (avoidSet.has(`${t}s`)) return true;
    if (banRel && WORKER_RELIGIOUS_BAN_SET.has(t)) return true;
    return false;
  };
  const kept = String(rawQuery || '')
    .replace(/[^a-zA-Z0-9\s-]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length >= 2 && !isBanned(w));
  if (kept.length >= 2) return kept.slice(0, 6).join(' ');
  const safeBrand = (brandVisualKeywords || [])
    .flatMap((kw) => String(kw || '').replace(/[^a-zA-Z0-9\s-]/g, ' ').split(/\s+/))
    .filter((w) => w.length >= 3 && !isBanned(w));
  if (safeBrand.length >= 2) return Array.from(new Set([...safeBrand.slice(0, 3), 'people', 'smiling'])).slice(0, 5).join(' ');
  const ind = resolveEffectiveVisualIndustryWorker(visualIndustry, avoidTerms);
  if (ind === 'dental') return 'dentist smiling patient dental clinic';
  if (ind === 'consulting') return 'business consultant team meeting laptop office';
  if (ind === 'accounting') return 'accountant working laptop office desk';
  return 'hispanic team meeting modern office laptop';
}

const WORKER_HANDS_ONLY_OR_SYMBOLIC_RX =
  /\b(hands?|palm|palms|fingers?|fist|reaching[\s-]?hands|helping[\s-]?hands|colored[\s-]?hands|colorful[\s-]?hands|painted[\s-]?hands|handprint|handprints|tree|leaves|leaf|puzzle|lightbulb|gears?|heart[\s-]?shape|wooden|burlap|ribbon)\b/i;

const WORKER_REAL_FULL_PERSON_RX =
  /\b(man|woman|men|women|face|smiling|smile|portrait|colleagues|coworkers|businesswoman|businessman|businessperson|doctor|dentist|chef|teacher|student|students|family|families|friends|pastor|preacher|worker|accountant|lawyer|mechanic|architect|engineer|customer|client|patient|manager|executive|consultant|leader|employee)\b/i;

function isHandsOnlyOrSymbolicTagsWorker(tagsNorm: string): string | null {
  if (!tagsNorm) return 'missing_tags';
  if (WORKER_HANDS_ONLY_OR_SYMBOLIC_RX.test(tagsNorm) && !WORKER_REAL_FULL_PERSON_RX.test(tagsNorm)) {
    return 'hands_only_or_symbolic_not_real_people';
  }
  if (/\bhands?\b/.test(tagsNorm) && /\b(tree|heart|puzzle|earth|globe|world|paint|painted|colorful|colored|burlap|paper|craft|circle|star)\b/.test(tagsNorm)) {
    return 'symbolic_hands_artwork_rejected';
  }
  return null;
}

function requiresStrictHispanicWorker(extraNotes?: string | null, visualKeywords?: string[] | null): boolean {
  const hay = `${extraNotes || ''} ${(visualKeywords || []).join(' ')}`
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
  return /\b(solo\s+personas?\s+hispanas?|unicamente\s+personas?\s+hispanas?|personas?\s+hispanas?|talento\s+hispano|rostros?\s+hispanos?|solo\s+latinos?|personas?\s+latinas?)\b/.test(hay);
}

export function detectBrandNameDriftWorker(
  texts: Array<string | null | undefined>,
  expectedBrandName?: string | null,
): { ok: boolean; driftedMatches: string[] } {
  const cleanBrand = String(expectedBrandName || '').replace(/™|®/g, '').trim();
  if (cleanBrand.length < 3 || cleanBrand.toLowerCase() === 'general') {
    return { ok: true, driftedMatches: [] };
  }
  const escaped = cleanBrand.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const brandHasAi = /\bai\b/i.test(cleanBrand);
  const drifted = new Set<string>();
  const rxBrand = new RegExp(`(?<![a-z0-9@._/#-])(${escaped}(?:\\s+ai)?)(?![a-z0-9._/-])`, 'gi');
  for (const raw of texts) {
    const s = String(raw || '');
    if (!s) continue;
    let m: RegExpExecArray | null;
    rxBrand.lastIndex = 0;
    while ((m = rxBrand.exec(s)) !== null) {
      const found = m[1];
      const trailingAi = /\s+ai$/i.test(found);
      if (trailingAi && !brandHasAi) {
        drifted.add(found);
      } else if (!trailingAi && found !== cleanBrand) {
        drifted.add(found);
      }
    }
  }
  return { ok: drifted.size === 0, driftedMatches: Array.from(drifted) };
}

export function detectMidSentenceSceneSplitsWorker(
  scenes: Array<{ index?: number; narration?: string | null }>,
): { ok: boolean; badSplits: Array<{ scene_index: number; detail: string }> } {
  const list = Array.isArray(scenes) ? scenes : [];
  const badSplits: Array<{ scene_index: number; detail: string }> = [];
  for (let i = 0; i < list.length - 1; i++) {
    const cur = String(list[i]?.narration || '').replace(/\s+/g, ' ').trim();
    const nxt = String(list[i + 1]?.narration || '').replace(/\s+/g, ' ').trim();
    if (!cur || !nxt) continue;
    const endsSentence = /[.!?…»"']$/.test(cur);
    const nextStartsLower = /^[a-záéíóúüñ]/.test(nxt);
    if (!endsSentence || nextStartsLower) {
      badSplits.push({
        scene_index: Number(list[i]?.index) || i + 1,
        detail: `Escena ${Number(list[i]?.index) || i + 1} cortada a mitad de frase ("${cur.slice(-28)}" → "${nxt.slice(0, 28)}")`,
      });
    }
  }
  return { ok: badSplits.length === 0, badSplits };
}

function computeVisionCriteriaHashWorker(params: {
  talentRegion?: string;
  visualIndustry?: string;
  avoidTerms?: string[];
  strictHispanicOnly?: boolean;
  sceneContext?: string;
}): string {
  const norm = {
    v: 6,
    sc: String(params.sceneContext || '').toLowerCase().replace(/\s+/g, ' ').trim().slice(0, 240),
    r: params.talentRegion === 'international' ? 'international' : 'latam',
    sh: params.strictHispanicOnly ? 1 : 0,
    i: String(params.visualIndustry || 'business').toLowerCase().trim(),
    a: Array.from(
      new Set((params.avoidTerms || []).map((t) => String(t || '').toLowerCase().trim()).filter((t) => t.length >= 3)),
    )
      .sort()
      .slice(0, 40),
  };
  const payload = JSON.stringify(norm);
  let h1 = 2166136261;
  let h2 = 0x811c9dc5;
  for (let i = 0; i < payload.length; i++) {
    const c = payload.charCodeAt(i);
    h1 ^= c;
    h1 = Math.imul(h1, 16777619);
    h2 ^= c + (i + 1) * 31;
    h2 = Math.imul(h2, 16777619);
  }
  return `v6_${(h1 >>> 0).toString(36)}_${(h2 >>> 0).toString(36)}`;
}

async function verifyStockCandidateWithVisionWorker(params: {
  clipKey: string;
  thumbnailUrl?: string | null;
  sceneContext: string;
  talentRegion: 'latam' | 'international';
  visualIndustry: string;
  avoidTerms: string[];
  strictHispanicOnly?: boolean;
  visionProxyUrl?: string | null;
}): Promise<{ approved: boolean; reason_es: string; cacheHit: boolean; costUsd: number }> {
  const criteriaHash = computeVisionCriteriaHashWorker({
    talentRegion: params.talentRegion,
    visualIndustry: params.visualIndustry,
    avoidTerms: params.avoidTerms,
    strictHispanicOnly: Boolean(params.strictHispanicOnly),
    sceneContext: params.sceneContext,
  });
  const memKey = `${params.clipKey}|${criteriaHash}`;
  const mem = workerVisionMemCache.get(memKey);
  if (mem) return { ...mem, cacheHit: true, costUsd: 0 };

  const thumb = String(params.thumbnailUrl || '').trim();

  // 0) Authenticated Edge Function Vision + persistent DB cache proxy (works with zero duplicated Cloud Run secrets!)
  if (!OPENAI_API_KEY && params.visionProxyUrl && params.visionProxyUrl.startsWith('https://') && WORKER_SECRET && thumb.startsWith('https://')) {
    try {
      const pCtrl = new AbortController();
      const pTimer = setTimeout(() => pCtrl.abort(), 14_000);
      const pRes = await fetch(params.visionProxyUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-creative-worker-secret': WORKER_SECRET,
        },
        body: JSON.stringify({
          action: 'worker_vision_eval',
          kind: 'clip_candidate',
          clip_key: params.clipKey,
          criteria_hash: criteriaHash,
          thumbnail_url: thumb,
          scene_context: params.sceneContext,
          talent_region: params.talentRegion,
          strict_hispanic_only: Boolean(params.strictHispanicOnly),
          visual_industry: params.visualIndustry,
          avoid_terms: params.avoidTerms,
        }),
        signal: pCtrl.signal,
      });
      clearTimeout(pTimer);
      if (pRes.ok) {
        const pj: any = await pRes.json();
        if (pj?.evaluated) {
          const hit = {
            approved: Boolean(pj.approved),
            reason_es: String(pj.reason_es || 'Verificado por Visión'),
          };
          workerVisionMemCache.set(memKey, hit);
          return {
            ...hit,
            cacheHit: Boolean(pj.cache_hit),
            costUsd: Number(pj.cost_usd || 0),
          };
        }
      }
    } catch {
      // Fall through gracefully
    }
  }

  // 1) Persistent DB cache lookup via Supabase REST
  if (SUPABASE_URL && SUPABASE_SERVICE_ROLE_KEY) {
    try {
      const qUrl =
        `${SUPABASE_URL}/rest/v1/creative_agent_clip_vision_cache` +
        `?clip_key=eq.${encodeURIComponent(params.clipKey)}&criteria_hash=eq.${encodeURIComponent(criteriaHash)}&select=approved,reason&limit=1`;
      const cCtrl = new AbortController();
      const cTimer = setTimeout(() => cCtrl.abort(), 3500);
      const cRes = await fetch(qUrl, {
        headers: {
          apikey: SUPABASE_SERVICE_ROLE_KEY,
          Authorization: `Bearer ${SUPABASE_SERVICE_ROLE_KEY}`,
        },
        signal: cCtrl.signal,
      });
      clearTimeout(cTimer);
      if (cRes.ok) {
        const rows: any = await cRes.json();
        if (Array.isArray(rows) && rows[0] && typeof rows[0].approved === 'boolean') {
          const hit = {
            approved: Boolean(rows[0].approved),
            reason_es: String(rows[0].reason || 'Aprobado desde caché de Visión'),
          };
          workerVisionMemCache.set(memKey, hit);
          return { ...hit, cacheHit: true, costUsd: 0 };
        }
      }
    } catch {
      // Non-blocking cache lookup
    }
  }

  if (!OPENAI_API_KEY || !thumb.startsWith('https://')) {
    return { approved: true, reason_es: 'Verificación visual omitida (sin miniatura o llave)', cacheHit: false, costUsd: 0 };
  }

  const avoidSample = (params.avoidTerms || []).slice(0, 28).join(', ') || 'ninguno';
  const regionRule =
    params.talentRegion === 'latam'
      ? 'Personas reales coherentes con Latinoamérica / audiencia hispana.'
      : 'Personas reales profesionales.';
  const prompt =
    `Auditor visual ESTRICTO de B-roll comercial para Reels. Escena (frase que dice la voz + lo que debe verse): "${params.sceneContext.slice(0, 240)}". ` +
    `Rubro visual: "${params.visualIndustry}". Personas: ${regionRule} PROHIBIDO: ${avoidSample}. ` +
    `Primero describe en what_is_seen_es lo que REALMENTE se ve. Luego RECHAZA (approved=false) si: (1) la toma NO acompaña ni ilustra la frase ni el rubro (ej. hoja de números, aula, montacargas en oficina o rubro ajeno; un B-roll limpio del rubro sí acompaña frases conceptuales/beneficio/CTA); ` +
    `(2) render 3D, maniquí, CGI, ilustración, vector o caricatura; (3) persona principal totalmente de espaldas sin rostro (mirar celular/laptop con rostro visible SÍ está bien); (4) aula escolar (salvo rubro education), mascarillas quirúrgicas/COVID o documentos/hojas de números; ` +
    `(5) solo manos/objetos sin rostros, sala vacía, oscura o borrosa; (6) viola PROHIBIDO o el perfil hispano solicitado. ` +
    `Devuelve SOLO JSON: {"what_is_seen_es":"máx 14 palabras","matches_phrase":boolean,"approved":boolean,"reason_es":"máx 14 palabras en español"}`;

  try {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 9000);
    const res = await fetch('https://api.openai.com/v1/chat/completions', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${OPENAI_API_KEY}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        model: 'gpt-4o-mini',
        temperature: 0,
        max_tokens: 140,
        response_format: { type: 'json_object' },
        messages: [
          {
            role: 'user',
            content: [
              { type: 'text', text: prompt },
              { type: 'image_url', image_url: { url: thumb, detail: 'low' } },
            ],
          },
        ],
      }),
      signal: ctrl.signal,
    });
    clearTimeout(timer);
    if (!res.ok) {
      return { approved: true, reason_es: `Visión temporalmente no disponible (${res.status})`, cacheHit: false, costUsd: 0 };
    }
    const data: any = await res.json();
    const pt = Number(data?.usage?.prompt_tokens || 280);
    const ct = Number(data?.usage?.completion_tokens || 60);
    const costUsd = Number(((pt * 0.15 + ct * 0.6) / 1_000_000).toFixed(6));
    const parsed = JSON.parse(String(data?.choices?.[0]?.message?.content || '{}'));
    const result = {
      approved: Boolean(parsed.approved) && parsed.matches_phrase !== false,
      reason_es: String(parsed.reason_es || (parsed.approved ? 'Personas reales aprobadas' : 'Rechazado por Visión')).slice(0, 140),
    };
    workerVisionMemCache.set(memKey, result);

    if (SUPABASE_URL && SUPABASE_SERVICE_ROLE_KEY) {
      fetch(`${SUPABASE_URL}/rest/v1/creative_agent_clip_vision_cache`, {
        method: 'POST',
        headers: {
          apikey: SUPABASE_SERVICE_ROLE_KEY,
          Authorization: `Bearer ${SUPABASE_SERVICE_ROLE_KEY}`,
          'Content-Type': 'application/json',
          Prefer: 'resolution=merge-duplicates',
        },
        body: JSON.stringify({
          clip_key: params.clipKey,
          criteria_hash: criteriaHash,
          approved: result.approved,
          reason: result.reason_es,
          vision_cost_usd: costUsd,
          metadata: result,
          checked_at: new Date().toISOString(),
        }),
      }).catch(() => {});
    }

    return { ...result, cacheHit: false, costUsd };
  } catch {
    return { approved: true, reason_es: 'Tiempo de espera en auditoría visual', cacheHit: false, costUsd: 0 };
  }
}

function detectStrictIndustry(
  briefText: string,
  brandFallbackText = '',
  opts?: { brandIndustry?: string | null; avoidTerms?: string[] | null },
): string {
  const norm = (s: string) =>
    stripNegativeClausesWorker(s)
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '');

  const PATTERNS: Array<{ id: string; rx: RegExp }> = [
    { id: 'church', rx: /\b(iglesias?|church|pastor(?:es|al)?|ministerio|culto|diezmos?|parroquia|congregacion|voluntarios?\s+de\s+iglesia|domingo)\b/g },
    { id: 'accounting', rx: /\b(contador(?:es|a|as)?|contabilidad|contable|multiempresa|registros?\s+contables?|cierre\s+contable|declaracion(?:es)?|impuestos?|iva|tributari\w*|fiscal|finanzas|cartera|cobranza|cobros?|cuotas?|facturacion|lotificadora|lotificacion)\b/g },
    { id: 'consulting', rx: /\b(consultor(?:es|a|ia)?|lean|kaizen|mejora\s+continua|transformacion\s+digital|automatizacion\s+empresarial|liderazgo\s+ejecutivo|estrategia\s+empresarial|eficiencia\s+operativa|asesoria\s+empresarial|procesos\s+empresariales)\b/g },
    { id: 'dental', rx: /\b(dental|dentistas?|odontolog\w*|ortodoncia|implantes?\s+dentales?|brackets|profilaxis)\b/g },
    { id: 'veterinary', rx: /\b(veterinari\w*|mascotas?|perros?|gatos?|clinica\s+veterinaria)\b/g },
    { id: 'health', rx: /\b(clinicas?|medic[oa]s?|doctor(?:es|a|as)?|farmacias?|salud|pacientes?|hospital(?:es)?|consultorios?|laboratorios?)\b/g },
    { id: 'restaurant', rx: /\b(restaurantes?|cafeterias?|cocinas?|chefs?|comidas?|baristas?|panaderias?|pastelerias?|comensales?|meseros?|menus?)\b/g },
    { id: 'automotive', rx: /\b(taller(?:es)?|mecanicos?|automotriz|vehiculos?|carros?|autos?|llantas?|repuestos?|frenos|mantenimiento\s+vehicular)\b/g },
    { id: 'construction', rx: /\b(construccion|obras?|arquitect[oa]s?|ingenier[oa]s?\s+civil\w*|planos?|remodelacion|proyectos?\s+de\s+obra|panel(?:es)?\s+solares?)\b/g },
    { id: 'legal', rx: /\b(abogad[oa]s?|bufetes?|juridic[oa]s?|notari[oa]s?|legal(?:es)?|contratos?\s+legales?|litigios?|despacho\s+legal)\b/g },
    { id: 'education', rx: /\b(academias?|escuelas?|colegios?|cursos?|educacion|universidad\w*|capacitacion|diplomados?|estudiantes?|alumnos?|docentes?|maestr[oa]s?|clases?)\b/g },
    { id: 'real_estate', rx: /\b(inmobiliarias?|bienes\s+raices|propiedades?|viviendas?|apartamentos?|hipotecas?|agentes?\s+inmobiliarios?)\b/g },
    { id: 'beauty', rx: /\b(salon(?:es)?\s+de\s+belleza|peluquerias?|esteticas?|spas?|barberias?|skincare|manicure|estilistas?)\b/g },
    { id: 'fitness', rx: /\b(gimnasios?|fitness|entrenadores?|entrenamiento|crossfit|yoga|nutricion|atletas?)\b/g },
    { id: 'warehouse', rx: /\b(bodegas?|ferreterias?|almacen(?:es)?|montacargas|despacho|logistica|mercaderia|estanterias?|inventario\s+fisico|bodeguer[oa]s?)\b/g },
    { id: 'retail', rx: /\b(tiendas?|punto\s+de\s+venta|pos\b|mostrador(?:es)?|boutiques?|supermercados?|comercios?|cajer[oa]s?|retail)\b/g },
  ];

  const banChurch = hasReligiousVisualBanWorker(opts?.avoidTerms);

  const score = (raw: string) => {
    const clean = norm(raw);
    let best = 'business';
    let bestScore = 0;
    for (const p of PATTERNS) {
      if (p.id === 'church' && banChurch) continue;
      const m = clean.match(p.rx);
      const sc = m ? m.length : 0;
      if (sc > bestScore) {
        bestScore = sc;
        best = p.id;
      }
    }
    return { best, bestScore };
  };

  const b = score(briefText);
  if (b.bestScore > 0) return b.best;

  const explicitBrandInd = String(opts?.brandIndustry || '').trim().toLowerCase();
  if (explicitBrandInd && explicitBrandInd !== 'business') {
    return explicitBrandInd === 'church' && banChurch ? 'business' : explicitBrandInd;
  }

  const f = score(brandFallbackText);
  if (f.bestScore > 0) return f.best;
  return 'business';
}

function pickIndustryFallbackVideoPool(
  topicText: string,
  talentRegion: 'latam' | 'international' = 'latam',
  opts?: { brandIndustry?: string | null; avoidTerms?: string[] | null },
): string[] {
  const pool = talentRegion === 'international' ? VERIFIED_COMMERCIAL_VIDEO_POOL : VERIFIED_HISPANIC_VIDEO_POOL;
  const ind = resolveEffectiveVisualIndustryWorker(detectStrictIndustry(topicText, '', opts), opts?.avoidTerms);
  return pool[ind] || pool.business;
}

export function inferSceneActionIntent(params: {
  narration?: string;
  visualCue?: string;
  subject?: string;
  action?: string;
  searchQuery?: string;
  sceneIndex: number;
  totalScenes: number;
  industry: string;
}): SceneActionIntent {
  const visualFirst = `${params.subject || ''} ${params.action || ''} ${params.visualCue || ''} ${params.searchQuery || ''}`
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
  const hay = `${visualFirst} ${params.narration || ''}`
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\b(?:se\s+lea\s+(?:bien\s+)?en\s+(?:el\s+)?celular|legible\s+en\s+(?:el\s+)?celular)\b/g, ' ');

  if (/\b(mirando su celular|revisando su celular|checking phone|smartphone|texting|whatsapp|mensaje en celular|sabado por la noche)\b/.test(hay)) {
    return 'checking_phone';
  }
  if (/\b(captura real|grabacion real|selector real|selector en la plataforma|interfaz real|cambie de empresa|tablero real)\b/.test(hay)) {
    return 'product_screen_demo';
  }
  if (/\b(bodega|almacen|montacargas|forklift|warehouse|estanteria|pallet|mercaderia|despacho|logistica|inventario fisico|bodeguero)\b/.test(hay)) {
    return 'warehouse_logistics';
  }
  if (/\b(contador(?:es|a|as)?|contabilidad|contable|registros?\s+contables?|accountant|accounting|bookkeeper|ledger|tax|payroll|abogad[oa]|lawyer|oficina|escritorio|office\s+desk|laptop|archivos?\s+y\s+sistemas?|finanzas|financiero|declaracion)\b/.test(visualFirst) ||
      (params.industry === 'accounting' && /\b(contador|contab|registros?|empresa|sistema|tiempo|horas|finanzas|cobrado|cartera)\b/.test(hay))) {
    return params.sceneIndex >= params.totalScenes - 1 ? 'warm_outcome' : 'office_desk_work';
  }
  if (/\b(taller|mecanico|mechanic|garage|vehiculo|auto\s+repair|obra|construccion|construction|architect|blueprint|solar|engineer|electrician|plumber|tecnico)\b/.test(hay)) {
    return 'field_technical';
  }
  if (/\b(academia|escuela|colegio|clase|aula|curso|estudiante|alumno|docente|maestro|teacher|classroom|students|training)\b/.test(hay)) {
    return 'education_training';
  }
  if (/\b(inmobiliaria|propiedad|vivienda|casa|apartamento|bienes\s+raices|real\s+estate|realtor|house\s+tour)\b/.test(hay)) {
    return 'real_estate_property';
  }
  if (/\b(tienda|mostrador|caja|punto\s+de\s+venta|pos\b|cashier|checkout|retail|boutique|supermercado|vendio\s+un\s+producto)\b/.test(hay)) {
    return 'retail_pos';
  }
  if (/\b(turno|turnos|voluntari|equipo|coordin|asignar|asignando|reunion|planific|servir|sirve|organiza|relevo|volunteer|team|meeting|planning|collaborat|schedule|shift)\b/.test(hay)) {
    return 'team_planning';
  }
  if (/\b(paciente|pacientes|doctor|dentista|dentist|odontolog|clinica|clinic|veterinari|vet|comensal|cocina|chef|barista|restaurante|restaurant|salon\s+de\s+belleza|peluqueria|spa|gimnasio|entrenador|fitness|atencion\s+al\s+cliente|consulta)\b/.test(hay)) {
    return 'customer_service_care';
  }
  if (params.sceneIndex >= params.totalScenes - 1) {
    return 'warm_outcome';
  }
  if (params.industry === 'church') {
    return params.sceneIndex === 0 ? 'checking_phone' : 'team_planning';
  }
  if (params.industry === 'accounting' || params.industry === 'legal') return 'office_desk_work';
  if (params.industry === 'warehouse') return 'warehouse_logistics';
  if (params.industry === 'retail') return 'retail_pos';
  if (params.industry === 'automotive' || params.industry === 'construction') return 'field_technical';
  if (params.industry === 'education') return 'education_training';
  if (params.industry === 'real_estate') return 'real_estate_property';
  if (['health', 'dental', 'veterinary', 'restaurant', 'beauty', 'fitness'].includes(params.industry)) {
    return 'customer_service_care';
  }
  return 'office_desk_work';
}

const UNIVERSAL_LOW_CLARITY_CLIPS_RX =
  /\b(silhouette|silhouettes|blur|blurred|blurry|out[\s-]?of[\s-]?focus|bokeh[\s-]?only|shadow[\s-]?only|backlit[\s-]?silhouette|back[\s-]?view|rear[\s-]?view|from[\s-]?behind|back[\s-]?of[\s-]?head|behind[\s-]?view|turned[\s-]?away|looking[\s-]?away|3d|3d[\s-]?render|3d[\s-]?model|mannequin|dummy|figurine|blender|avatar|sculpture|plastic[\s-]?figure|spreadsheet|spreadsheet[\s-]?review|financial[\s-]?report|tax[\s-]?documents|paperwork|accounting[\s-]?sheet|balance[\s-]?sheet|number[\s-]?analysis|printed[\s-]?table|newspaper|invoice[\s-]?paper|homeless|scars|beggar|funchal|madeira|landmark|monument|statue|fountain|tourist|tourism|castle|drone|aerial|skyline|cityscape|time[\s-]?lapse|pedestrian|pedestrian[\s-]?zone|traffic[\s-]?jam|empty[\s-]?street|mental[\s-]?health|emotional[\s-]?distress|loneliness|sadness|hoodie|coronavirus|covid|covid-?19|pandemic|quarantine|mask|face[\s-]?mask|surgical[\s-]?mask|medical[\s-]?mask|respirator|blackboard|chalkboard|chalk)\b/i;

const UNIVERSAL_CONFLICT_CLASSROOM_RX =
  /\b(classroom|schoolroom|school[\s-]?desk|lecture[\s-]?hall|schoolchildren|teacher[\s-]?board)\b/i;

const UNIVERSAL_CONFLICT_WAREHOUSE_RX =
  /\b(forklift|forklift[\s-]?driver|forklift[\s-]?truck|pallet|pallets|dry[\s-]?mortar|building[\s-]?supply|construction[\s-]?material|cargo|warehouse|warehouse[\s-]?worker|loading[\s-]?dock|shipping[\s-]?container|freight|textile|factory[\s-]?worker|industrial[\s-]?hall|sack)\b/i;

const UNIVERSAL_CONFLICT_BEAUTY_FASHION_RX =
  /\b(hairdresser|hairstylist|beauty[\s-]?salon|hair[\s-]?styling|hair[\s-]?care|hairstyle|curly[\s-]?hair|salon[\s-]?cape|makeover|manicure|pedicure|makeup|cosmetics|barber|barbershop|fashion|runway|thailand|model[\s-]?posing)\b/i;

const UNIVERSAL_CONFLICT_VINYL_MUSIC_RX =
  /\b(vinyl|turntable|phonograph|record[\s-]?player|stylus|tonearm|gramophone|dj|disco)\b/i;

export function evaluateClipActionFit(params: {
  tags: string;
  actionIntent: SceneActionIntent;
  industry: string;
  query?: string;
}): { ok: boolean; bonus: number; reason: string | null } {
  const tagsRaw = String(params.tags || '').trim();
  const tagsNorm = tagsRaw.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  const qNorm = String(params.query || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  const ind = String(params.industry || 'business').toLowerCase();
  if (!tagsNorm) return { ok: false, bonus: 0, reason: 'missing_tags' };

  if (UNIVERSAL_LOW_CLARITY_CLIPS_RX.test(tagsNorm)) {
    return { ok: false, bonus: 0, reason: `low_action_or_blurry_clip (${tagsRaw.slice(0, 56)})` };
  }
  if (ind !== 'education' && UNIVERSAL_CONFLICT_CLASSROOM_RX.test(tagsNorm)) {
    return { ok: false, bonus: 0, reason: `setting_conflict_classroom (${tagsRaw.slice(0, 56)})` };
  }

  const wantsWarehouseOrConstruction =
    params.actionIntent === 'warehouse_logistics' ||
    ind === 'warehouse' ||
    ind === 'construction' ||
    /\b(warehouse|forklift|pallet|cargo|logistics|factory|construction|inventory|bodega|almacen)\b/.test(qNorm);
  if (!wantsWarehouseOrConstruction && UNIVERSAL_CONFLICT_WAREHOUSE_RX.test(tagsNorm)) {
    return { ok: false, bonus: 0, reason: `setting_conflict_warehouse (${tagsRaw.slice(0, 56)})` };
  }

  const wantsBeautyOrFashion =
    ind === 'beauty' || /\b(hair|salon|beauty|barber|spa|makeup|fashion|stylist|estetica|peluqueria)\b/.test(qNorm);
  if (!wantsBeautyOrFashion && UNIVERSAL_CONFLICT_BEAUTY_FASHION_RX.test(tagsNorm)) {
    return { ok: false, bonus: 0, reason: `setting_conflict_beauty_fashion (${tagsRaw.slice(0, 56)})` };
  }

  const wantsMusicVinyl = /\b(vinyl|turntable|music|dj|phonograph|concert)\b/.test(qNorm);
  if (!wantsMusicVinyl && UNIVERSAL_CONFLICT_VINYL_MUSIC_RX.test(tagsNorm)) {
    return { ok: false, bonus: 0, reason: `setting_conflict_vinyl_music (${tagsRaw.slice(0, 56)})` };
  }

  const hasHuman = /\b(people|person|man|woman|men|women|team|group|family|families|friends|smiling|volunteer|volunteers|worker|owner|manager|doctor|dentist|chef|customer|client|patient|staff|colleagues|coworkers|pastor|preacher|student|teacher|children|kids|accountant|lawyer|architect|engineer|mechanic|trainer|coach|agent|employee|businessman|businesswoman|professional|consultant|executive)\b/.test(tagsNorm);
  if (!hasHuman) {
    return { ok: false, bonus: 0, reason: `no_human_action (${tagsRaw.slice(0, 56)})` };
  }
  const handsCheck = isHandsOnlyOrSymbolicTagsWorker(tagsNorm);
  if (handsCheck) {
    return { ok: false, bonus: 0, reason: `${handsCheck} (${tagsRaw.slice(0, 56)})` };
  }

  switch (params.actionIntent) {
    case 'checking_phone': {
      const hasPhoneAction = /\b(phone|smartphone|mobile|cellphone|texting|typing|screen|message|call)\b/.test(tagsNorm);
      if (!hasPhoneAction) {
        return { ok: false, bonus: 0, reason: `action_mismatch:checking_phone (${tagsRaw.slice(0, 56)})` };
      }
      return { ok: true, bonus: 4, reason: null };
    }
    case 'office_desk_work':
    case 'product_screen_demo': {
      const hasOfficeAction =
        /\b(laptop|computer|monitor|screen|typing|desk|office|workplace|accounting|finance|financial|calculator|documents?|paperwork|notebook|writing|tablet|business|corporate|executive|employee|manager|professional|working|payroll|chart|analytics|report)\b/.test(
          tagsNorm,
        );
      if (!hasOfficeAction) {
        return { ok: false, bonus: 0, reason: `action_mismatch:${params.actionIntent} (${tagsRaw.slice(0, 56)})` };
      }
      return { ok: true, bonus: 4, reason: null };
    }
    case 'warehouse_logistics': {
      const hasWarehouseAction =
        /\b(warehouse|inventory|boxes|shelf|shelves|storage|logistics|cargo|pallet|forklift|shipping|delivery|package|clipboard|tablet|worker|stock)\b/.test(
          tagsNorm,
        );
      if (!hasWarehouseAction) {
        return { ok: false, bonus: 0, reason: `action_mismatch:warehouse_logistics (${tagsRaw.slice(0, 56)})` };
      }
      return { ok: true, bonus: 4, reason: null };
    }
    case 'retail_pos': {
      const hasRetailAction =
        /\b(store|shop|retail|cashier|checkout|register|pos|payment|counter|customer|boutique|shopping|barcode|tablet|merchant|owner)\b/.test(
          tagsNorm,
        );
      if (!hasRetailAction) {
        return { ok: false, bonus: 0, reason: `action_mismatch:retail_pos (${tagsRaw.slice(0, 56)})` };
      }
      return { ok: true, bonus: 4, reason: null };
    }
    case 'field_technical': {
      const hasFieldAction =
        /\b(mechanic|garage|car|vehicle|repair|workshop|tools|wrench|construction|engineer|architect|blueprint|hardhat|helmet|solar|technician|builder|site|inspecting|worker)\b/.test(
          tagsNorm,
        );
      if (!hasFieldAction) {
        return { ok: false, bonus: 0, reason: `action_mismatch:field_technical (${tagsRaw.slice(0, 56)})` };
      }
      return { ok: true, bonus: 4, reason: null };
    }
    case 'education_training': {
      const hasEduAction =
        /\b(teacher|student|students|classroom|school|university|learning|study|studying|lecture|course|training|workshop|notebook|laptop|books|academy)\b/.test(
          tagsNorm,
        );
      if (!hasEduAction) {
        return { ok: false, bonus: 0, reason: `action_mismatch:education_training (${tagsRaw.slice(0, 56)})` };
      }
      return { ok: true, bonus: 4, reason: null };
    }
    case 'real_estate_property': {
      const hasEstateAction =
        /\b(house|home|apartment|property|real[\s-]?estate|realtor|agent|keys|couple|architect|interior|living[\s-]?room|building|tour|buying|consultation)\b/.test(
          tagsNorm,
        );
      if (!hasEstateAction) {
        return { ok: false, bonus: 0, reason: `action_mismatch:real_estate_property (${tagsRaw.slice(0, 56)})` };
      }
      return { ok: true, bonus: 4, reason: null };
    }
    case 'team_planning': {
      const hasTeamAction =
        /\b(team|teamwork|meeting|discussion|planning|collaborat|group|volunteer|volunteers|colleagues|coworkers|talking|laptop|tablet|notes|notebook|table|working|helping|organizing|fellowship|workshop|brainstorm)\b/.test(
          tagsNorm,
        );
      const isSolemnPrayerNotPlanning = /\b(kneeling|church[\s-]?pew|crucifix|altar|candle|cemetery|funeral|devotion|contemplation)\b/.test(tagsNorm);
      const isPassivePortraitOnly =
        /\b(portrait|selfie|posing|looking at camera|close[\s-]?up face)\b/.test(tagsNorm) &&
        !/\b(meeting|teamwork|planning|laptop|tablet|discussion|working|volunteer|group|helping)\b/.test(tagsNorm);
      if (!hasTeamAction || isPassivePortraitOnly || isSolemnPrayerNotPlanning) {
        return { ok: false, bonus: 0, reason: `action_mismatch:team_planning (${tagsRaw.slice(0, 56)})` };
      }
      return { ok: true, bonus: 4, reason: null };
    }
    case 'inventory_system_demo': {
      const hasSystemOrInventoryAction =
        /\b(laptop|computer|tablet|screen|typing|desk|office|warehouse|inventory|boxes|shelf|shelves|storage|logistics|cashier|checkout|register|pos|payment|counter|store|shop|barcode|scanner|accounting|dashboard|monitor|working)\b/.test(
          tagsNorm,
        );
      const isJustWalking =
        /\b(walking|corridor|hallway|stairs|lobby|commute|street)\b/.test(tagsNorm) &&
        !/\b(laptop|tablet|boxes|inventory|warehouse|counter|checkout|working|desk|computer)\b/.test(tagsNorm);
      if (!hasSystemOrInventoryAction || isJustWalking) {
        return { ok: false, bonus: 0, reason: `action_mismatch:inventory_system_demo (${tagsRaw.slice(0, 56)})` };
      }
      return { ok: true, bonus: 4, reason: null };
    }
    case 'customer_service_care': {
      const hasServiceAction =
        /\b(customer|client|patient|doctor|dentist|dental|clinic|hospital|vet|veterinarian|store|shop|retail|counter|cashier|chef|kitchen|waiter|restaurant|salon|spa|fitness|trainer|gym|helping|service|consultation|smiling|talking|handshake|care)\b/.test(
          tagsNorm,
        );
      if (!hasServiceAction) {
        return { ok: false, bonus: 0, reason: `action_mismatch:customer_service_care (${tagsRaw.slice(0, 56)})` };
      }
      return { ok: true, bonus: 3, reason: null };
    }
    case 'warm_outcome':
    default: {
      const hasWarmth =
        /\b(smiling|smile|happy|joy|team|teamwork|family|community|handshake|welcoming|together|success|celebrat|worship|fellowship|friendly|meeting|office|laptop|consultation)\b/.test(
          tagsNorm,
        );
      if (!hasWarmth) {
        return { ok: false, bonus: 0, reason: `action_mismatch:warm_outcome (${tagsRaw.slice(0, 56)})` };
      }
      return { ok: true, bonus: 2, reason: null };
    }
  }
}

export function selectSemanticClipsForScenes(params: {
  topicText: string;
  brandFallbackText?: string;
  brandIndustry?: string | null;
  avoidTerms?: string[];
  recentBrandClipKeys?: Set<string> | string[];
  scenes: Array<{ narration?: string; visual_cue?: string }>;
  targetCount: number;
  talentRegion?: 'latam' | 'international';
  creativeDirection?: string;
}): string[] {
  const region = params.talentRegion === 'international' ? 'international' : 'latam';
  const avoidTerms = Array.isArray(params.avoidTerms) ? params.avoidTerms : [];
  const industry = resolveEffectiveVisualIndustryWorker(
    detectStrictIndustry(params.topicText, params.brandFallbackText || '', {
      brandIndustry: params.brandIndustry,
      avoidTerms,
    }),
    avoidTerms,
  );
  const banReligious = hasReligiousVisualBanWorker(avoidTerms);
  const recentSet = new Set<string>(
    Array.isArray(params.recentBrandClipKeys)
      ? params.recentBrandClipKeys
      : params.recentBrandClipKeys
        ? Array.from(params.recentBrandClipKeys)
        : [],
  );
  const normTxt = (s: string) =>
    String(s || '')
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '');

  const dirNorm = normTxt(params.creativeDirection || '');
  const avoidPaperCalc =
    /\b(sin excel|sin hojas|sin calculadora|sin papel|sin papeles|sin oficinas aburridas)\b/.test(dirNorm) ||
    avoidTerms.includes('excel') ||
    avoidTerms.includes('calculator') ||
    avoidTerms.includes('paper');
  const avoidCoffee = avoidTerms.includes('coffee') || avoidTerms.includes('cafe');

  // Strictly isolate specialized industries & exclude ANY clip that violates "Qué evitar"!
  const eligible = AUDITED_BRIGHT_CLIP_CATALOG.filter((c) => {
    if (region === 'latam' && !c.latam) return false;
    if (avoidPaperCalc && (c.url.includes('/47416/') || c.url.includes('/46685/') || c.url.includes('/4809/'))) return false;
    if (avoidCoffee && (c.url.includes('/796/') || c.url.includes('/3574/') || c.url.includes('/810/'))) return false;
    if (banReligious && c.industries.length === 1 && c.industries[0] === 'church') return false;
    if (industry === 'church' && !c.industries.includes('church')) return false;
    if (c.industries.length === 1 && c.industries[0] === 'church' && industry !== 'church') return false;
    if (c.industries.length === 1 && c.industries[0] === 'restaurant' && industry !== 'restaurant') return false;
    if (c.industries.length === 1 && c.industries[0] === 'health' && industry !== 'health' && industry !== 'dental') return false;
    if (c.industries.length === 1 && c.industries[0] === 'accounting' && industry !== 'accounting') return false;
    return true;
  });

  const used = new Set<string>();
  const picked: string[] = [];
  const sceneList = Array.isArray(params.scenes) && params.scenes.length > 0 ? params.scenes : [{ narration: params.topicText }];
  const totalCount = Math.max(params.targetCount, sceneList.length);

  for (let sIdx = 0; sIdx < totalCount && picked.length < params.targetCount; sIdx++) {
    const sc = sceneList[sIdx % sceneList.length] || { narration: params.topicText, visual_cue: '' };
    const sceneHay = normTxt(`${sc.narration || ''} ${sc.visual_cue || ''}`);
    const actionIntent = inferSceneActionIntent({
      narration: sc.narration,
      visualCue: sc.visual_cue,
      sceneIndex: sIdx,
      totalScenes: totalCount,
      industry,
    });

    let bestUrl: string | null = null;
    let bestScore = -999;

    for (const clip of eligible) {
      if (used.has(clip.url)) continue;
      let score = 0;
      if (clip.industries.includes(industry)) score += 6;
      if (clip.actions.includes(actionIntent)) score += 18;
      if (sIdx === 0 && clip.heroOpener) score += 8;
      if (recentSet.has(`mixkit:${clip.url}`) || recentSet.has(clip.url)) score -= 24;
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

  for (const u of pickIndustryFallbackVideoPool(params.topicText, region, { brandIndustry: params.brandIndustry, avoidTerms })) {
    if (picked.length >= params.targetCount + 4) break;
    if (!used.has(u) && !recentSet.has(`mixkit:${u}`)) {
      used.add(u);
      picked.push(u);
    }
  }
  for (const u of pickIndustryFallbackVideoPool(params.topicText, region, { brandIndustry: params.brandIndustry, avoidTerms })) {
    if (picked.length >= params.targetCount + 4) break;
    if (!used.has(u)) {
      used.add(u);
      picked.push(u);
    }
  }
  return picked;
}

const BANNED_VIDEO_TAGS_RX =
  /\b(ai[\s-]?generated|animation|animated|cartoon|anime|3d[\s-]?render|illustration|vector|clipart|clip[\s-]?art|drawing|sketch|comic|painting|watercolor|digital[\s-]?art|cgi|green[\s-]?screen|abstract|fractal|particle|neon|cyberpunk|sci-?fi|robot|logo|intro|template|motion[\s-]?graphics|burlap|canvas|fabric[\s-]?texture|texture|pattern|craft|handmade|origami|collage|paper[\s-]?craft|flat[\s-]?lay|painted[\s-]?hands|handprint|handprints|doodle|infographic|stick[\s-]?figure|statue|mannequin|doll|toy|wooden[\s-]?figure|wooden[\s-]?blocks|scrabble|chalkboard|blackboard)\b/i;

const OFF_TOPIC_ANIMAL_TAGS_RX =
  /\b(dog|dogs|puppy|puppies|german[\s-]?shepherd|shepherd[\s-]?dog|cat|cats|kitten|animal|animals|wildlife|sheep|lamb|flock|pasture|cow|cattle|horse|bird|birds|fish|insect|lion|tiger|wolf|bear|deer|pet|pets|zoo|livestock|farm[\s-]?animal|duck|swan|owl|eagle|butterfly|monkey|elephant)\b/i;

const OFF_TOPIC_COFFEE_FOOD_TAGS_RX =
  /\b(coffee|coffee[\s-]?cup|espresso|latte|cappuccino|mug|tea[\s-]?cup|barista|cafe|pouring[\s-]?coffee|food|pizza|burger|cake|dessert|cooking|breakfast|drink|beverage|wine|beer|cocktail)\b/i;

const OFF_TOPIC_ROMANCE_WEATHER_TAGS_RX =
  /\b(kiss|kissing|romance|romantic|lovers|honeymoon|bikini|swimwear|lingerie|nightclub|snow|winter|skiing|snowboard|beach|surfing|baby|newborn|toddler|sunglasses)\b/i;

const OFF_TOPIC_SLEEP_OUTDOOR_TAGS_RX =
  /\b(bedroom|sleepwear|pajamas|pyjamas|pillow|bedside|lying[\s-]?in[\s-]?bed|woman[\s-]?in[\s-]?bed|man[\s-]?in[\s-]?bed|candlelight|picnic|camping|tent|campsite|forest|woods|hiking|trail)\b/i;

const OFF_TOPIC_CORPORATE_FOR_CHURCH_RX =
  /\b(corporate|startup|marketing|skyscraper|stock[\s-]?market|boardroom|forex|crypto|office[\s-]?building|office|conference|congress|seminar|convention|lanyard|name[\s-]?badge|networking|presentation|podcast|microphone|radio|payroll|business|businessman|businesswoman|businessperson|suit|necktie|tie|cubicle|briefcase|accounting|finance|employee|coworker|workplace|executive|tired|exhausted|overtime|interview|job|sport|sports|fitness|workout|exercise|running|runner|jogging|marathon|race|athlete|gymnastics|stretching|sportswear|yoga|cycling|swimming|fountain|tourism|tourist|landmark|monument|statue|castle|drone|aerial|skyline|cityscape)\b/i;

const OFF_TOPIC_HARD_CHURCH_JUNK_RX =
  /\b(skyscraper|stock[\s-]?market|boardroom|forex|crypto|conference|congress|seminar|convention|lanyard|name[\s-]?badge|podcast|microphone|radio|payroll|sport|sports|fitness|workout|exercise|running|runner|jogging|marathon|race|athlete|gymnastics|stretching|sportswear|yoga|cycling|swimming|fountain|tourism|tourist|landmark|monument|statue|castle|drone|aerial|skyline|cityscape)\b/i;

const OFF_TOPIC_STREET_FOR_CHURCH_PHONE_RX =
  /\b(city[\s-]?street|traffic|sidewalk|pedestrian|sunglasses|man[\s-]?bun|shopping|beach|driving|nightclub|party|bar|alcohol)\b/i;

const CHURCH_MINISTRY_ANCHOR_RX =
  /\b(church|christian|worship|bible|pray|prayer|chapel|pastor|preacher|ministry|congregation|volunteer|volunteers|charity|fellowship|sunday|faith|choir|gospel|churchgoers)\b/i;

const CHURCH_HUMAN_PRESENCE_RX =
  /\b(people|person|man|woman|men|women|family|families|group|smiling|children|kids|friends|team|congregation|volunteer|volunteers|pastor|worship|choir)\b/i;

export interface SceneMediaOverride {
  slot: 'cover' | 'opening' | 'development' | 'closing' | number;
  url: string;
  media_type: 'image' | 'video';
  label?: string;
}

export interface SceneMediaAuditEntry {
  scene_index: number;
  scene_role: 'opening' | 'development' | 'closing';
  scene_action_intent: SceneActionIntent;
  action_match_verified: boolean;
  needs_user_media_review: boolean;
  narration_excerpt: string;
  search_query: string;
  fallback_queries_tried: string[];
  pixabay_hits_total: number;
  pixabay_rejected_reasons: string[];
  selected_source: 'user_assigned_media' | 'pixabay_live' | 'approved_brand_media' | 'audited_catalog';
  selected_candidate: string;
  final_mp4_clip: string;
  fallback_reason: string | null;
}

export interface VideoMetadataProbe {
  width: number;
  height: number;
  duration_s: number;
  aspect_ratio: string;
  codec: string;
  audio_codec: string;
}

export function evaluatePixabayVideoHit(params: {
  tags: string;
  query: string;
  industry: string;
  actionIntent?: SceneActionIntent;
  avoidTerms?: string[];
}): { accepted: boolean; score: number; rejectReason: string | null } {
  const tagsRaw = String(params.tags || '').trim();
  const tagsNorm = tagsRaw.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  const queryNorm = String(params.query || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  const ind = resolveEffectiveVisualIndustryWorker(params.industry || 'business', params.avoidTerms);

  if (!tagsNorm) return { accepted: false, score: 0, rejectReason: 'missing_tags' };
  if (BANNED_VIDEO_TAGS_RX.test(tagsRaw)) {
    return { accepted: false, score: 0, rejectReason: `synthetic_or_non_camera (${tagsRaw.slice(0, 56)})` };
  }
  const handsCheck = isHandsOnlyOrSymbolicTagsWorker(tagsNorm);
  if (handsCheck) {
    return { accepted: false, score: 0, rejectReason: `${handsCheck} (${tagsRaw.slice(0, 56)})` };
  }
  const allowsAnimals = ind === 'veterinary' || /\b(dog|cat|pet|vet|animal)\b/.test(queryNorm);
  if (!allowsAnimals && OFF_TOPIC_ANIMAL_TAGS_RX.test(tagsNorm)) {
    return { accepted: false, score: 0, rejectReason: `off_topic_animal (${tagsRaw.slice(0, 56)})` };
  }
  const allowsCoffeeFood = ind === 'restaurant' || /\b(coffee|cafe|chef|barista|food|restaurant|kitchen)\b/.test(queryNorm);
  if (!allowsCoffeeFood && OFF_TOPIC_COFFEE_FOOD_TAGS_RX.test(tagsNorm)) {
    return { accepted: false, score: 0, rejectReason: `off_topic_coffee_or_food (${tagsRaw.slice(0, 56)})` };
  }
  const allowsRomanceWeather = /\b(wedding|romance|couple|snow|winter|beach|baby)\b/.test(queryNorm);
  if (!allowsRomanceWeather && OFF_TOPIC_ROMANCE_WEATHER_TAGS_RX.test(tagsNorm)) {
    return { accepted: false, score: 0, rejectReason: `off_topic_romance_or_weather (${tagsRaw.slice(0, 56)})` };
  }
  const allowsSleepOutdoor =
    ind === 'hotel' ||
    ind === 'tourism' ||
    /\b(bedroom|bed|sleep|mattress|hotel|picnic|camping|forest|woods|hike|hiking|nature)\b/.test(queryNorm);
  if (!allowsSleepOutdoor && OFF_TOPIC_SLEEP_OUTDOOR_TAGS_RX.test(tagsNorm)) {
    return { accepted: false, score: 0, rejectReason: `off_topic_bedroom_or_forest (${tagsRaw.slice(0, 56)})` };
  }
  const isExplicitChurchActionQuery =
    ind === 'church' &&
    /\b(writing|notebook|clipboard|notes|pen|paper|desk|stressed|worried|frustrated|thoughtful|qr|scan|report|reports|dashboard|laptop|computer|tablet|working|greeting|friends|family|smiling|talking|welcome|friendly|team|people|person|man|woman)\b/.test(queryNorm) &&
    !/\b(church|volunteer|volunteers|worship|chapel|bible|pray|prayer|sermon)\b/.test(queryNorm);
  if (ind === 'church') {
    if (isExplicitChurchActionQuery) {
      if (OFF_TOPIC_HARD_CHURCH_JUNK_RX.test(tagsNorm)) {
        return { accepted: false, score: 0, rejectReason: `off_topic_corporate_for_church (${tagsRaw.slice(0, 56)})` };
      }
    } else if (OFF_TOPIC_CORPORATE_FOR_CHURCH_RX.test(tagsNorm)) {
      return { accepted: false, score: 0, rejectReason: `off_topic_corporate_for_church (${tagsRaw.slice(0, 56)})` };
    }
  }
  // Universal action-fit evaluation across ALL industries (rejects blurry silhouettes, warehouse forklifts in accounting, hairdressers in office scenes, vinyl turntables, and clips that do NOT show the requested scene action!)
  let actionBonus = 0;
  if (params.actionIntent) {
    const actionCheck = evaluateClipActionFit({
      tags: tagsRaw,
      actionIntent: params.actionIntent,
      industry: ind,
      query: queryNorm,
    });
    if (!actionCheck.ok) {
      return { accepted: false, score: 0, rejectReason: actionCheck.reason };
    }
    actionBonus = actionCheck.bonus;
  }
  // Strict scene-fit gate applied ONLY to church industry so conferences, podcasts & generic office people
  // never sneak into church Auto Real — falling back cleanly to the approved ministerial bank instead.
  if (ind === 'church') {
    const isPhoneScene =
      params.actionIntent === 'checking_phone' ||
      (/\b(phone|smartphone|mobile|cellphone|pastor)\b/.test(queryNorm) &&
        !/\b(volunteer|volunteers|team|meeting|community|family|worship|sunday|service)\b/.test(queryNorm));
    if (isPhoneScene) {
      if (!/\b(phone|smartphone|mobile|cellphone|texting)\b/i.test(tagsNorm)) {
        return { accepted: false, score: 0, rejectReason: `church_phone_scene_mismatch (${tagsRaw.slice(0, 56)})` };
      }
      if (OFF_TOPIC_STREET_FOR_CHURCH_PHONE_RX.test(tagsNorm)) {
        return { accepted: false, score: 0, rejectReason: `church_phone_off_topic_setting (${tagsRaw.slice(0, 56)})` };
      }
    } else if (isExplicitChurchActionQuery) {
      if (!CHURCH_HUMAN_PRESENCE_RX.test(tagsNorm)) {
        return { accepted: false, score: 0, rejectReason: `church_scene_mismatch (${tagsRaw.slice(0, 56)})` };
      }
    } else if (!CHURCH_MINISTRY_ANCHOR_RX.test(tagsNorm) || !CHURCH_HUMAN_PRESENCE_RX.test(tagsNorm)) {
      return { accepted: false, score: 0, rejectReason: `church_scene_mismatch (${tagsRaw.slice(0, 56)})` };
    }
  }
  for (const av of params.avoidTerms || []) {
    const cleanAv = String(av || '').toLowerCase().trim();
    if (cleanAv.length >= 3) {
      const escapedAv = cleanAv.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      if (new RegExp(`\\b${escapedAv}\\b`, 'i').test(tagsNorm)) {
        return { accepted: false, score: 0, rejectReason: `avoid_term:${cleanAv} (${tagsRaw.slice(0, 56)})` };
      }
    }
  }

  const STOP = new Set([
    'the', 'and', 'for', 'with', 'from', 'real', 'modern', 'bright', 'checking', 'looking',
    'together', 'happy', 'worried', 'button', 'action', 'call', 'collaborating', 'organizing', 'schedules', 'clean',
  ]);
  const SYNONYMS: Record<string, string[]> = {
    pastor: ['man', 'person', 'leader', 'preacher', 'church', 'minister', 'christian', 'people'],
    phone: ['phone', 'smartphone', 'mobile', 'cellphone', 'texting', 'call', 'screen', 'message', 'hand'],
    smartphone: ['phone', 'smartphone', 'mobile', 'cellphone', 'texting', 'screen'],
    church: ['church', 'christian', 'worship', 'bible', 'pray', 'prayer', 'chapel', 'community', 'people', 'family', 'congregation'],
    volunteer: ['volunteer', 'team', 'teamwork', 'group', 'community', 'people', 'meeting', 'friends', 'helping', 'planning'],
    team: ['team', 'teamwork', 'meeting', 'group', 'people', 'office', 'colleagues', 'coworkers', 'discussion', 'planning'],
    meeting: ['meeting', 'discussion', 'team', 'teamwork', 'office', 'conference', 'talking', 'people', 'planning'],
    business: ['business', 'office', 'executive', 'manager', 'laptop', 'computer', 'work', 'team', 'meeting', 'corporate'],
    office: ['office', 'desk', 'laptop', 'work', 'business', 'meeting', 'computer', 'corporate', 'workplace'],
    accountant: ['accountant', 'accounting', 'finance', 'financial', 'payroll', 'tax', 'calculator', 'office', 'desk', 'laptop', 'computer', 'business', 'documents', 'workplace'],
    accounting: ['accounting', 'accountant', 'finance', 'financial', 'payroll', 'calculator', 'office', 'desk', 'laptop', 'documents'],
    finance: ['finance', 'financial', 'accounting', 'accountant', 'calculator', 'office', 'laptop', 'chart', 'business', 'desk'],
    financial: ['financial', 'finance', 'accounting', 'accountant', 'office', 'laptop', 'documents', 'business', 'desk'],
    documents: ['documents', 'document', 'paperwork', 'papers', 'folder', 'notebook', 'desk', 'office', 'writing', 'laptop'],
    laptop: ['laptop', 'computer', 'screen', 'work', 'desk', 'office', 'typing', 'monitor'],
    desk: ['desk', 'office', 'workplace', 'laptop', 'computer', 'table', 'working'],
    warehouse: ['warehouse', 'logistics', 'boxes', 'inventory', 'storage', 'delivery', 'worker', 'shipping'],
    inventory: ['inventory', 'warehouse', 'boxes', 'shelf', 'shelves', 'tablet', 'storage', 'logistics', 'stock'],
    retail: ['store', 'shop', 'shopping', 'customer', 'cashier', 'boutique', 'retail', 'payment'],
    billing: ['cashier', 'checkout', 'payment', 'laptop', 'office', 'accounting', 'invoice', 'computer', 'desk'],
    doctor: ['doctor', 'clinic', 'hospital', 'medical', 'dentist', 'health', 'patient', 'nurse'],
    dentist: ['dentist', 'dental', 'clinic', 'doctor', 'tooth', 'teeth', 'patient', 'medical'],
    dental: ['dental', 'dentist', 'clinic', 'tooth', 'teeth', 'patient', 'medical'],
    veterinarian: ['veterinarian', 'vet', 'clinic', 'dog', 'cat', 'pet', 'animal', 'doctor'],
    mechanic: ['mechanic', 'garage', 'car', 'auto', 'vehicle', 'repair', 'workshop', 'tools'],
    garage: ['garage', 'workshop', 'mechanic', 'car', 'auto', 'vehicle', 'repair'],
    architect: ['architect', 'blueprint', 'construction', 'engineer', 'plan', 'building', 'site', 'helmet'],
    construction: ['construction', 'builder', 'engineer', 'architect', 'site', 'hardhat', 'helmet', 'blueprint'],
    lawyer: ['lawyer', 'legal', 'attorney', 'office', 'contract', 'documents', 'desk', 'meeting'],
    teacher: ['teacher', 'classroom', 'school', 'students', 'education', 'learning', 'university', 'course'],
    students: ['students', 'student', 'classroom', 'school', 'university', 'learning', 'study', 'teacher'],
    chef: ['chef', 'kitchen', 'cooking', 'restaurant', 'food', 'culinary', 'waiter'],
    fitness: ['fitness', 'gym', 'workout', 'trainer', 'exercise', 'training', 'sport'],
    salon: ['salon', 'hairdresser', 'hairstylist', 'beauty', 'spa', 'stylist', 'skincare'],
    estate: ['real', 'estate', 'property', 'house', 'office', 'business', 'architect', 'meeting', 'laptop', 'team', 'agent'],
    property: ['property', 'estate', 'house', 'office', 'business', 'meeting', 'laptop', 'team', 'client'],
    sales: ['sales', 'business', 'team', 'meeting', 'office', 'client', 'laptop', 'handshake', 'manager'],
    calendar: ['calendar', 'office', 'laptop', 'desk', 'planning', 'meeting', 'schedule', 'business', 'work'],
  };

  const qTokens = queryNorm.split(/[^a-z0-9]+/).filter((t) => t.length >= 3 && !STOP.has(t));
  let score = actionBonus;
  let matched = 0;
  for (const tok of qTokens) {
    const expansions = SYNONYMS[tok] || [tok];
    if (expansions.some((exp) => new RegExp(`\\b${exp}`, 'i').test(tagsNorm))) {
      matched += 1;
      score += tagsNorm.includes(tok) ? 4 : 2;
    }
  }
  if (/\b(people|person|man|woman|men|women|team|group|family|families|friends|smiling|human|colleagues)\b/.test(tagsNorm)) {
    score += 1;
  }
  if (matched === 0 || score < 6) {
    return {
      accepted: false,
      score,
      rejectReason: `low_relevance(score=${score}, tags="${tagsRaw.slice(0, 56)}")`,
    };
  }
  return { accepted: true, score, rejectReason: null };
}

function buildSceneFallbackQueries(
  primaryQuery: string,
  industry: string,
  narration: string,
  actionIntent?: SceneActionIntent,
  avoidTerms: string[] = [],
  brandVisualKeywords?: string[] | null,
): string[] {
  const effInd = resolveEffectiveVisualIndustryWorker(industry, avoidTerms);
  const cleanPrimary = sanitizeStockQueryAgainstAvoidWorker(primaryQuery, avoidTerms, effInd, brandVisualKeywords);
  const qL = cleanPrimary.toLowerCase();
  const nL = String(narration || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  const fallbacks: string[] = [];

  if (effInd === 'church' && (/\bpastor\b/.test(qL) || /\b(celular|telefono|whatsapp|sabado|noche|phone|smartphone)\b/.test(`${qL} ${nL}`))) {
    fallbacks.push('man looking at smartphone evening', 'person checking phone night');
  }
  if (effInd === 'church' && /\b(volunteer|team|meeting|voluntari|equipo|coordin|reunion|domingo)\b/.test(`${qL} ${nL}`)) {
    fallbacks.push('church volunteer team helping', 'church fellowship smiling people');
  }
  if (effInd === 'church') {
    fallbacks.push('church worship people smiling', 'christian family prayer church');
  } else if (effInd === 'consulting') {
    fallbacks.push(
      'business consultant team meeting laptop office',
      'executive woman working laptop bright office',
      'colleagues reviewing strategy tablet office',
      'business team smiling modern office',
    );
  } else if (effInd === 'accounting') {
    fallbacks.push('accountant working laptop office desk', 'office worker computer desk documents', 'business person typing laptop office');
  } else if (effInd === 'legal') {
    fallbacks.push('lawyer office meeting documents laptop', 'business professional desk laptop office');
  } else if (actionIntent === 'office_desk_work' || actionIntent === 'product_screen_demo') {
    fallbacks.push(
      'business team meeting laptop modern office',
      'office colleagues smiling laptop desk',
      'professional working laptop bright office',
    );
  } else if (actionIntent === 'warehouse_logistics' || effInd === 'warehouse') {
    fallbacks.push('warehouse worker tablet inventory', 'logistics team checking boxes');
  } else if (actionIntent === 'retail_pos' || effInd === 'retail') {
    fallbacks.push('retail shop owner smiling customer', 'store cashier tablet payment');
  } else if (effInd === 'dental') {
    fallbacks.push(
      'smiling woman happy teeth portrait',
      'doctor talking patient modern clinic',
      'happy smiling person confident portrait',
      'doctor smiling modern clinic',
      'dentist smiling patient clinic',
    );
  } else if (effInd === 'veterinary') {
    fallbacks.push('veterinarian dog clinic care', 'vet examining pet clinic');
  } else if (effInd === 'health') {
    fallbacks.push('doctor patient medical consultation clinic', 'nurse doctor hospital tablet');
  } else if (effInd === 'automotive') {
    fallbacks.push('auto mechanic repairing car garage', 'mechanic workshop tools vehicle');
  } else if (effInd === 'construction') {
    fallbacks.push('architect engineer blueprint construction', 'construction workers reviewing plan');
  } else if (effInd === 'education') {
    fallbacks.push('teacher students classroom laptop', 'university students studying together');
  } else if (effInd === 'real_estate') {
    fallbacks.push('real estate agent modern home couple', 'architect showing house plans');
  } else if (effInd === 'restaurant') {
    fallbacks.push('chef cooking restaurant kitchen', 'restaurant waiter serving smiling customer');
  } else if (effInd === 'beauty') {
    fallbacks.push('beauty salon stylist client', 'spa facial skincare relaxing');
  } else if (effInd === 'fitness') {
    fallbacks.push('fitness coach gym training', 'people exercising modern gym');
  } else {
    fallbacks.push(
      'business team meeting laptop office',
      'office worker laptop desk smiling',
      'colleagues collaborating tablet bright office',
      'team coordinator checking smartphone office',
    );
  }

  return Array.from(
    new Set(
      fallbacks
        .map((f) => sanitizeStockQueryAgainstAvoidWorker(f, avoidTerms, effInd, brandVisualKeywords))
        .filter((f) => f.length >= 4 && f.toLowerCase() !== qL),
    ),
  );
}

const PIXABAY_VIDEO_CACHE_TTL_MS = 24 * 60 * 60 * 1000;
const pixabayVideoCache = new Map<
  string,
  {
    ts: number;
    totalRaw: number;
    accepted: Array<{ id: string; url: string; thumbnail?: string; tags: string; score: number }>;
    rejectedReasons: string[];
  }
>();

async function searchPixabayVideosLive(
  rawQuery: string,
  opts?: { industry?: string; actionIntent?: SceneActionIntent; avoidTerms?: string[] },
): Promise<{
  totalRaw: number;
  accepted: Array<{ id: string; url: string; thumbnail?: string; tags: string; score: number }>;
  rejectedReasons: string[];
}> {
  if (!PIXABAY_API_KEY) return { totalRaw: 0, accepted: [], rejectedReasons: ['pixabay_api_key_not_configured'] };
  const industry = resolveEffectiveVisualIndustryWorker(opts?.industry || 'business', opts?.avoidTerms);
  const cleanQ = sanitizeStockQueryAgainstAvoidWorker(
    String(rawQuery || '')
      .replace(/[^a-zA-Z0-9\s-]/g, ' ')
      .replace(/\b(ai|generated|3d|render|logo|text|ad|poster|general|excel|spreadsheet)\b/gi, ' ')
      .replace(/\s+/g, ' ')
      .trim()
      .split(' ')
      .slice(0, 5)
      .join(' '),
    opts?.avoidTerms || [],
    industry,
  );
  if (cleanQ.length < 3) return { totalRaw: 0, accepted: [], rejectedReasons: ['empty_query'] };

  const actionKey = opts?.actionIntent || 'any';
  const avoidKey = (opts?.avoidTerms || []).join(',');
  const cacheKey = `${cleanQ.toLowerCase()}|${industry}|${actionKey}|${avoidKey}`;
  const cached = pixabayVideoCache.get(cacheKey);
  if (cached && Date.now() - cached.ts < PIXABAY_VIDEO_CACHE_TTL_MS) {
    return { totalRaw: cached.totalRaw, accepted: cached.accepted, rejectedReasons: cached.rejectedReasons };
  }

  try {
    const url =
      `https://pixabay.com/api/videos/?key=${encodeURIComponent(PIXABAY_API_KEY)}` +
      `&q=${encodeURIComponent(cleanQ)}&video_type=film&safesearch=true&per_page=18`;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 7500);
    const res = await fetch(url, { signal: controller.signal });
    clearTimeout(timer);
    if (!res.ok) return { totalRaw: 0, accepted: [], rejectedReasons: [`pixabay_http_${res.status}`] };
    const data: any = await res.json();
    const rawHits: any[] = Array.isArray(data?.hits) ? data.hits : [];

    const accepted: Array<{ id: string; url: string; thumbnail?: string; tags: string; score: number }> = [];
    const rejectedReasons: string[] = [];

    for (const h of rawHits) {
      if (!h) continue;
      if (Number(h.duration || 0) < 4) {
        rejectedReasons.push(`id=${h.id}: too_short(${h.duration}s)`);
        continue;
      }
      if (String(h.type || 'film').toLowerCase() !== 'film') {
        rejectedReasons.push(`id=${h.id}: non_film(${h.type})`);
        continue;
      }
      const vidUrl = String(h.videos?.large?.url || h.videos?.medium?.url || '').trim();
      const thumbUrl = String(h.videos?.medium?.thumbnail || h.videos?.small?.thumbnail || h.videos?.large?.thumbnail || '').trim();
      if (!vidUrl.startsWith('https://')) {
        rejectedReasons.push(`id=${h.id}: missing_https_url`);
        continue;
      }
      const ev = evaluatePixabayVideoHit({
        tags: String(h.tags || ''),
        query: cleanQ,
        industry,
        actionIntent: opts?.actionIntent,
        avoidTerms: opts?.avoidTerms,
      });
      if (!ev.accepted) {
        if (rejectedReasons.length < 6) {
          rejectedReasons.push(`id=${h.id}: ${ev.rejectReason}`);
        }
        continue;
      }
      accepted.push({
        id: String(h.id),
        url: vidUrl,
        thumbnail: thumbUrl || undefined,
        tags: String(h.tags || ''),
        score: ev.score,
      });
    }

    accepted.sort((a, b) => b.score - a.score);
    const result = { totalRaw: rawHits.length, accepted, rejectedReasons };
    pixabayVideoCache.set(cacheKey, { ts: Date.now(), ...result });
    if (pixabayVideoCache.size > 140) {
      const firstKey = pixabayVideoCache.keys().next().value;
      if (firstKey) pixabayVideoCache.delete(firstKey);
    }
    return result;
  } catch (err: any) {
    return { totalRaw: 0, accepted: [], rejectedReasons: [`fetch_error:${String(err?.message || err).slice(0, 60)}`] };
  }
}

async function normalizeRemoteVideoToFullHd(params: {
  remoteUrl: string;
  workDir: string;
  clipsDir: string;
  jobId: string;
  outputFileName: string;
  listenPort: number;
}): Promise<{ localUrl: string; absPath: string } | null> {
  const rawPath = path.join(params.clipsDir, `raw_${Date.now()}_${Math.random().toString(36).slice(2, 6)}.mp4`);
  const normPath = path.join(params.clipsDir, params.outputFileName);
  try {
    if (params.remoteUrl.startsWith('file://') || fs.existsSync(params.remoteUrl)) {
      const srcPath = params.remoteUrl.startsWith('file://') ? fileURLToPath(params.remoteUrl) : params.remoteUrl;
      fs.copyFileSync(srcPath, rawPath);
    } else {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 16000);
      const res = await fetch(params.remoteUrl, { signal: controller.signal });
      clearTimeout(timer);
      if (!res.ok) return null;
      const buf = Buffer.from(await res.arrayBuffer());
      if (buf.byteLength < 60_000 || buf.byteLength > 45_000_000) return null;
      fs.writeFileSync(rawPath, buf);
    }

    await execFileAsync(FFMPEG_BIN, [
      '-y',
      '-v', 'error',
      '-i', rawPath,
      '-t', '12',
      '-an',
      '-vf', 'scale=1080:1920:force_original_aspect_ratio=increase,crop=1080:1920,fps=30,eq=brightness=0.055:contrast=1.06:saturation=1.15,unsharp=3:3:0.45',
      '-c:v', 'libx264',
      '-preset', 'veryfast',
      '-crf', '19',
      '-g', '30',
      '-pix_fmt', 'yuv420p',
      '-movflags', '+faststart',
      normPath,
    ]);

    try { fs.unlinkSync(rawPath); } catch {}
    if (fs.existsSync(normPath) && fs.statSync(normPath).size > 40_000) {
      return {
        localUrl: `http://127.0.0.1:${params.listenPort}/_local_clip/${encodeURIComponent(params.jobId)}/${params.outputFileName}`,
        absPath: normPath,
      };
    }
    return null;
  } catch {
    try { fs.unlinkSync(rawPath); } catch {}
    return null;
  }
}

export function matchOverrideForSceneSlot(
  overrides: SceneMediaOverride[],
  sceneIndex: number,
  totalScenes: number,
): SceneMediaOverride | null {
  for (const ov of overrides) {
    if (typeof ov.slot === 'number') {
      // 1-based scene numbers (1..14) match exact sceneIndex + 1; slot 0 maps strictly to sceneIndex 0
      if ((ov.slot === 0 && sceneIndex === 0) || (ov.slot >= 1 && ov.slot === sceneIndex + 1)) return ov;
    } else if (ov.slot === 'opening' && sceneIndex === 0) {
      return ov;
    } else if (ov.slot === 'closing' && sceneIndex === totalScenes - 1) {
      return ov;
    } else if (ov.slot === 'development' && sceneIndex > 0 && sceneIndex < totalScenes - 1) {
      return ov;
    }
  }
  return null;
}

export function buildContextualSceneQuery(params: {
  rawQuery?: string;
  narration?: string;
  visualCue?: string;
  industry: string;
  sceneIndex: number;
  totalScenes: number;
  cleanTags: string[];
}): string {
  const raw = String(params.rawQuery || '').trim();
  const rawNorm = raw.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  const hay = `${params.visualCue || ''} ${params.narration || ''}`
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');

  const isBareOrAmbiguousPastor =
    /\bpastor\b/.test(rawNorm) && !/\b(phone|smartphone|church|sermon|bible|preach|community|volunteer|team)\b/.test(rawNorm);
  const isNonVisualUiQuery = /\b(call to action|button|logo|cta|end card|outro|closing screen|banner|graphic)\b/.test(rawNorm);
  const isTooShort = !raw || raw.length < 6 || rawNorm.split(/\s+/).filter(Boolean).length < 2;

  if (!isTooShort && !isBareOrAmbiguousPastor && !isNonVisualUiQuery) {
    return raw;
  }

  if (params.industry === 'church') {
    if (/\b(celular|telefono|whatsapp|sabado|noche|mensaje|preocup|revisando|mirando|phone)\b/.test(`${rawNorm} ${hay}`)) {
      return 'pastor checking phone';
    }
    if (/\b(voluntari|equipo|coordin|reunion|turno|servir|sirve|organiza|lideres|domingo)\b/.test(`${rawNorm} ${hay}`)) {
      return 'church volunteer team meeting';
    }
    if (params.sceneIndex === 0) return 'pastor checking phone';
    if (params.sceneIndex === params.totalScenes - 1) return 'church community welcoming people';
    return 'church volunteer team meeting';
  }

  if (params.cleanTags[params.sceneIndex]) return `${params.cleanTags[params.sceneIndex]} people smiling`;
  if (params.cleanTags[0]) return `${params.cleanTags[0]} people`;
  return 'business team office';
}

export async function resolveMovingVideoClips(params: {
  workDir: string;
  jobId: string;
  topicText: string;
  brandFallbackText?: string;
  brandIndustry?: string | null;
  brandVisualKeywords?: string[] | null;
  recentBrandClipKeys?: string[];
  initialVisionAudit?: WorkerVisionCostAudit | null;
  scenes?: Array<{
    narration?: string;
    subject?: string;
    action?: string;
    visual_cue?: string;
    video_search_query?: string;
    planned_media?: {
      source?: string;
      media_type?: 'video' | 'image' | 'none';
      url?: string | null;
      label?: string;
      search_query?: string;
      candidate_tags?: string;
      action_match_verified?: boolean;
      needs_review?: boolean;
    };
  }>;
  videoTags: string[];
  targetCount: number;
  talentRegion?: 'latam' | 'international';
  creativeDirection?: string;
  avoidTerms?: string[];
  explicitUserPhotoDataUrl?: string | null;
  explicitUserPhotoLabel?: string | null;
  sceneMediaOverrides?: SceneMediaOverride[];
  listenPort?: number;
  pixabaySearchOverride?: (
    query: string,
    opts?: { industry?: string; actionIntent?: SceneActionIntent; avoidTerms?: string[] },
  ) => Promise<{
    totalRaw: number;
    accepted: Array<{ id: string; url: string; thumbnail?: string; tags: string; score: number }>;
    rejectedReasons: string[];
  }>;
  visionVerifyOverride?: (params: {
    clipKey: string;
    thumbnailUrl?: string | null;
    sceneContext: string;
    talentRegion: 'latam' | 'international';
    visualIndustry: string;
    avoidTerms: string[];
  }) => Promise<{ approved: boolean; reason_es: string; cacheHit: boolean; costUsd: number }>;
  visionProxyUrl?: string | null;
  strictHispanicOnly?: boolean;
  disableNetworkCatalogFallback?: boolean;
  /** Legacy behaviour: fill a phrase with ANY unused catalog clip. Off by default (causes voice/image mismatch). */
  allowUnrelatedCatalogFallback?: boolean;
}): Promise<{
  clipUrls: string[];
  sceneMedia: Array<{ kind: 'video' | 'photo'; src: string; scene_index?: number }>;
  realCoverDataUrl: string | null;
  audit: SceneMediaAuditEntry[];
  usedClipKeys: string[];
  visionAudit: WorkerVisionCostAudit;
}> {
  const clipsDir = path.join(params.workDir, 'clips');
  fs.mkdirSync(clipsDir, { recursive: true });
  activeClipDirs.set(params.jobId, clipsDir);
  const listenPort = params.listenPort || PORT;

  const avoidTerms = Array.isArray(params.avoidTerms) ? params.avoidTerms : [];
  const detectedIndustry = detectStrictIndustry(params.topicText, params.brandFallbackText || '', {
    brandIndustry: params.brandIndustry,
    avoidTerms,
  });
  const industry = resolveEffectiveVisualIndustryWorker(detectedIndustry, avoidTerms);
  const region = params.talentRegion === 'international' ? 'international' : 'latam';
  const sceneList =
    Array.isArray(params.scenes) && params.scenes.length > 0
      ? params.scenes
      : [{ narration: params.topicText, visual_cue: '', video_search_query: '' }];
  const totalScenes = Math.max(1, Math.min(14, Math.max(params.targetCount, sceneList.length)));

  const cleanTags = Array.from(
    new Set(
      (params.videoTags || [])
        .map((t) => String(t || '').toLowerCase().replace(/[^a-z-]/g, '').trim())
        .filter((t) => t.length >= 3),
    ),
  ).slice(0, 6);

  const recentBrandSet = new Set<string>(
    (params.recentBrandClipKeys || []).map((k) => String(k || '').trim()).filter(Boolean),
  );

  // Precompute industry-safe Mixkit semantic candidates (filtered by avoidTerms + deprioritizing recent Brand Kit clips!)
  const semanticCandidates = selectSemanticClipsForScenes({
    topicText: params.topicText,
    brandFallbackText: params.brandFallbackText,
    brandIndustry: params.brandIndustry,
    avoidTerms,
    recentBrandClipKeys: recentBrandSet,
    scenes: sceneList,
    targetCount: totalScenes + 4,
    talentRegion: region,
    creativeDirection: params.creativeDirection,
  });

  // Precompute approved local brand stock photos for this strict visual industry
  const approvedBrandPhotos = STOCK_BANK.filter((s) =>
    industry === 'church' ? s.category === 'church' : s.category !== 'church',
  );

  const overrides = Array.isArray(params.sceneMediaOverrides) ? params.sceneMediaOverrides : [];
  const usedPixIds = new Set<string>();
  const rejectedVisionPixIds = new Set<string>();
  const usedMixkitUrls = new Set<string>();
  const usedStockFiles = new Set<string>();
  const usedPlannedUrls = new Set<string>();
  const usedClipKeys: string[] = [];
  const normalizedUrlCache = new Map<string, { localUrl: string; absPath: string }>();

  const visionAudit: WorkerVisionCostAudit = params.initialVisionAudit
    ? {
        max_candidates_per_scene: MAX_VISION_CANDIDATES_PER_SCENE,
        candidates_evaluated: Number(params.initialVisionAudit.candidates_evaluated || 0),
        cache_hits: Number(params.initialVisionAudit.cache_hits || 0),
        api_calls: Number(params.initialVisionAudit.api_calls || 0),
        approved_count: Number(params.initialVisionAudit.approved_count || 0),
        rejected_count: Number(params.initialVisionAudit.rejected_count || 0),
        estimated_cost_usd: Number(params.initialVisionAudit.estimated_cost_usd || 0),
        rejected_samples: Array.isArray(params.initialVisionAudit.rejected_samples)
          ? [...params.initialVisionAudit.rejected_samples]
          : [],
      }
    : {
        max_candidates_per_scene: MAX_VISION_CANDIDATES_PER_SCENE,
        candidates_evaluated: 0,
        cache_hits: 0,
        api_calls: 0,
        approved_count: 0,
        rejected_count: 0,
        estimated_cost_usd: 0,
        rejected_samples: [],
      };
  const visionVerifyFn =
    params.visionVerifyOverride ||
    ((args: {
      clipKey: string;
      thumbnailUrl?: string | null;
      sceneContext: string;
      talentRegion: 'latam' | 'international';
      visualIndustry: string;
      avoidTerms: string[];
    }) =>
      verifyStockCandidateWithVisionWorker({
        ...args,
        strictHispanicOnly: Boolean(params.strictHispanicOnly),
        visionProxyUrl: params.visionProxyUrl || null,
      }));

  const sceneMedia: Array<{ kind: 'video' | 'photo'; src: string; scene_index?: number }> = [];
  const clipUrls: string[] = [];
  const audit: SceneMediaAuditEntry[] = [];
  let firstClipLocalPath: string | null = null;
  let coverOverrideDataUrl: string | null = null;

  // Check if user assigned an explicit Cover media override
  const coverOverride = overrides.find((o) => o.slot === 'cover' && o.media_type === 'image');
  if (coverOverride?.url) {
    coverOverrideDataUrl = await fetchImageAsDataUrl(coverOverride.url);
  }

  const targetDemoSceneIdx0 = sceneList.findIndex(
    (s: any, idx: number) => idx > 0 && idx < totalScenes - 1 && s?.media_requirement === 'real_screen_capture',
  );

  for (let i = 0; i < totalScenes; i++) {
    // Extra B-roll cut slots (when targetCount > sceneList.length for crisp 2-3s pacing) inherit narration context
    // WITHOUT inheriting planned_media so they always pull a fresh unique clip!
    const isExtraCutSlot = i >= sceneList.length;
    const baseSc = sceneList[i] || sceneList[i % sceneList.length] || { narration: params.topicText, visual_cue: '', video_search_query: '' };
    const sc = isExtraCutSlot ? { ...baseSc, planned_media: undefined } : baseSc;
    const role: 'opening' | 'development' | 'closing' =
      i === 0 ? 'opening' : i === totalScenes - 1 ? 'closing' : 'development';
    const narrationExcerpt = String(sc.narration || '').replace(/\s+/g, ' ').trim().slice(0, 96);
    const sceneActionIntent = inferSceneActionIntent({
      narration: sc.narration,
      visualCue: sc.visual_cue,
      subject: sc.subject,
      action: sc.action,
      searchQuery: sc.video_search_query,
      sceneIndex: i,
      totalScenes,
      industry,
    });

    // 1) Respect explicit user-assigned photo or clip for THIS exact scene slot FIRST!
    const rawSlotOv = isExtraCutSlot ? null : matchOverrideForSceneSlot(overrides, i, totalScenes);
    const skipBroadDevOverride =
      Boolean(rawSlotOv && rawSlotOv.slot === 'development' && totalScenes >= 4 && targetDemoSceneIdx0 >= 0 && i !== targetDemoSceneIdx0);
    const slotOv = skipBroadDevOverride ? null : rawSlotOv;
    if (slotOv?.url) {
      if (slotOv.media_type === 'video') {
        const norm = await normalizeRemoteVideoToFullHd({
          remoteUrl: slotOv.url,
          workDir: params.workDir,
          clipsDir,
          jobId: params.jobId,
          outputFileName: `scene_${i}_user.mp4`,
          listenPort,
        });
        if (norm) {
          usedPlannedUrls.add(slotOv.url);
          if (!firstClipLocalPath) firstClipLocalPath = norm.absPath;
          sceneMedia.push({ kind: 'video', src: norm.localUrl , scene_index: i });
          clipUrls.push(norm.localUrl);
          audit.push({
            scene_index: i + 1,
            scene_role: role,
            scene_action_intent: sceneActionIntent,
            action_match_verified: true,
            needs_user_media_review: false,
            narration_excerpt: narrationExcerpt,
            search_query: '(user_assigned_video)',
            fallback_queries_tried: [],
            pixabay_hits_total: 0,
            pixabay_rejected_reasons: [],
            selected_source: 'user_assigned_media',
            selected_candidate: slotOv.label || slotOv.url,
            final_mp4_clip: `scene_${i}_user.mp4`,
            fallback_reason: null,
          });
          continue;
        }
      } else {
        const photoData = await fetchImageAsDataUrl(slotOv.url);
        if (photoData) {
          usedPlannedUrls.add(slotOv.url);
          if (i === 0 && !coverOverrideDataUrl) coverOverrideDataUrl = photoData;
          sceneMedia.push({ kind: 'photo', src: photoData , scene_index: i });
          audit.push({
            scene_index: i + 1,
            scene_role: role,
            scene_action_intent: sceneActionIntent,
            action_match_verified: true,
            needs_user_media_review: false,
            narration_excerpt: narrationExcerpt,
            search_query: '(user_assigned_photo)',
            fallback_queries_tried: [],
            pixabay_hits_total: 0,
            pixabay_rejected_reasons: [],
            selected_source: 'user_assigned_media',
            selected_candidate: slotOv.label || slotOv.url,
            final_mp4_clip: `user_photo_scene_${i}`,
            fallback_reason: null,
          });
          continue;
        }
      }
    }

    // If user selected a single custom_photo_url in Studio (without slot overrides), honor it in Opening Scene 0
    if (i === 0 && overrides.length === 0 && params.explicitUserPhotoDataUrl && targetDemoSceneIdx0 < 0) {
      sceneMedia.push({ kind: 'photo', src: params.explicitUserPhotoDataUrl , scene_index: i });
      audit.push({
        scene_index: 1,
        scene_role: 'opening',
        scene_action_intent: sceneActionIntent,
        action_match_verified: true,
        needs_user_media_review: false,
        narration_excerpt: narrationExcerpt,
        search_query: '(user_selected_opening_photo)',
        fallback_queries_tried: [],
        pixabay_hits_total: 0,
        pixabay_rejected_reasons: [],
        selected_source: 'user_assigned_media',
        selected_candidate: params.explicitUserPhotoLabel || 'Foto seleccionada por el usuario',
        final_mp4_clip: 'user_photo_opening',
        fallback_reason: null,
      });
      continue;
    }

    // 1.5) Honor PRE-VERIFIED planned_media from «Guion y escenas» preview lock (STRICTLY ZERO DUPLICATES!)
    const planned = sc.planned_media;
    const plannedUrlStr = planned?.url ? String(planned.url) : '';
    if (
      planned &&
      plannedUrlStr &&
      /^https?:\/\//i.test(plannedUrlStr) &&
      planned.source !== 'missing_product_capture' &&
      !usedPlannedUrls.has(plannedUrlStr)
    ) {
      const plannedIsVideo = planned.media_type === 'video' || /\.(mp4|mov|webm)(\?|$)/i.test(plannedUrlStr);
      if (plannedIsVideo) {
        const outName = `scene_${i}_planned.mp4`;
        const norm = await normalizeRemoteVideoToFullHd({
          remoteUrl: plannedUrlStr,
          workDir: params.workDir,
          clipsDir,
          jobId: params.jobId,
          outputFileName: outName,
          listenPort,
        });
        if (norm) {
          usedPlannedUrls.add(plannedUrlStr);
          const explicitKey = String((planned as any).clip_key || '').trim();
          const pixIdM = plannedUrlStr.match(/\/(\d+)(?:-\d+)?_(?:large|medium|small|tiny)/) || String(planned.label || '').match(/#(\d+)/);
          if (explicitKey) {
            const idPart = explicitKey.replace(/^pixabay_(?:video|photo):/, '');
            if (/^\d+$/.test(idPart)) usedPixIds.add(idPart);
            usedClipKeys.push(explicitKey);
          } else if (pixIdM?.[1]) {
            usedPixIds.add(pixIdM[1]);
            usedClipKeys.push(`pixabay_video:${pixIdM[1]}`);
          } else {
            usedClipKeys.push(`url:${plannedUrlStr}`);
          }
          if (!firstClipLocalPath) firstClipLocalPath = norm.absPath;
          sceneMedia.push({ kind: 'video', src: norm.localUrl , scene_index: i });
          clipUrls.push(norm.localUrl);
          audit.push({
            scene_index: i + 1,
            scene_role: role,
            scene_action_intent: sceneActionIntent,
            action_match_verified: planned.action_match_verified !== false,
            needs_user_media_review: Boolean(planned.needs_review),
            narration_excerpt: narrationExcerpt,
            search_query: String(planned.search_query || sc.video_search_query || '(planned_preview_locked)'),
            fallback_queries_tried: [],
            pixabay_hits_total: 1,
            pixabay_rejected_reasons: [],
            selected_source:
              planned.source === 'user_assigned_media'
                ? 'user_assigned_media'
                : planned.source === 'audited_catalog'
                  ? 'audited_catalog'
                  : 'pixabay_live',
            selected_candidate: planned.label || plannedUrlStr,
            final_mp4_clip: outName,
            fallback_reason: 'locked_from_scene_plan_preview',
          });
          continue;
        }
      } else {
        const photoData = await fetchImageAsDataUrl(plannedUrlStr);
        if (photoData) {
          usedPlannedUrls.add(plannedUrlStr);
          const explicitKey = String((planned as any).clip_key || '').trim();
          const pixPhotoM = String(planned.label || '').match(/#(\d+)/);
          if (explicitKey) {
            usedClipKeys.push(explicitKey);
          } else if (pixPhotoM?.[1]) {
            usedClipKeys.push(`pixabay_photo:${pixPhotoM[1]}`);
          } else {
            usedClipKeys.push(`url:${plannedUrlStr}`);
          }
          if (i === 0 && !coverOverrideDataUrl) coverOverrideDataUrl = photoData;
          sceneMedia.push({ kind: 'photo', src: photoData , scene_index: i });
          audit.push({
            scene_index: i + 1,
            scene_role: role,
            scene_action_intent: sceneActionIntent,
            action_match_verified: planned.action_match_verified !== false,
            needs_user_media_review: Boolean(planned.needs_review),
            narration_excerpt: narrationExcerpt,
            search_query: String(planned.search_query || '(planned_photo_locked)'),
            fallback_queries_tried: [],
            pixabay_hits_total: 0,
            pixabay_rejected_reasons: [],
            selected_source: planned.source === 'user_assigned_media' ? 'user_assigned_media' : 'approved_brand_media',
            selected_candidate: planned.label || plannedUrlStr,
            final_mp4_clip: `planned_photo_scene_${i}`,
            fallback_reason: 'locked_from_scene_plan_preview',
          });
          continue;
        }
      }
    }

    // 2) Live Pixabay HD video search per scene + Vision verification (MAX 3/scene, DB-cached, ZERO duplicates, recent-clip cooldown!)
    const rawPrimaryQuery = buildContextualSceneQuery({
      rawQuery: sc.video_search_query,
      narration: sc.narration,
      visualCue: sc.visual_cue,
      industry,
      sceneIndex: i,
      totalScenes,
      cleanTags,
    });
    const primaryQuery = sanitizeStockQueryAgainstAvoidWorker(
      rawPrimaryQuery,
      avoidTerms,
      industry,
      params.brandVisualKeywords,
    );

    const fallbackQueries = buildSceneFallbackQueries(
      primaryQuery,
      industry,
      `${sc.subject || ''} ${sc.action || ''} ${sc.narration || ''} ${sc.visual_cue || ''}`,
      sceneActionIntent,
      avoidTerms,
      params.brandVisualKeywords,
    );
    const queriesTried: string[] = [];
    let totalPixHits = 0;
    const allRejected: string[] = [];
    let chosenPix: { id: string; url: string; tags: string; score: number; usedQuery: string } | null = null;
    const searchFn = params.pixabaySearchOverride || (PIXABAY_API_KEY ? searchPixabayVideosLive : null);
    const sceneCtx = `FRASE: «${String(sc.narration || '').trim()}» | DEBE VERSE: ${[sc.visual_cue, sc.subject, sc.action].filter(Boolean).join('; ')}`.trim();

    if (searchFn) {
      const candidatePool: Array<{ id: string; url: string; thumbnail?: string; tags: string; score: number; usedQuery: string; isRecent: boolean }> = [];
      const seenCandidateIds = new Set<string>();
      const queryOrder = isExtraCutSlot
        ? [...fallbackQueries, primaryQuery].slice(0, 4)
        : [primaryQuery, ...fallbackQueries.slice(0, 3)];

      for (const candidateQ of queryOrder) {
        if (candidateQ !== primaryQuery) queriesTried.push(candidateQ);
        const searchRes = await searchFn(candidateQ, {
          industry,
          actionIntent: sceneActionIntent,
          avoidTerms,
        });
        totalPixHits += searchRes.totalRaw;
        for (const r of searchRes.rejectedReasons) {
          if (allRejected.length < 8) allRejected.push(`[${candidateQ}] ${r}`);
        }
        for (const h of searchRes.accepted) {
          const cKey = `pixabay_video:${h.id}`;
          if (
            usedPixIds.has(h.id) ||
            rejectedVisionPixIds.has(h.id) ||
            usedPlannedUrls.has(h.url) ||
            seenCandidateIds.has(h.id) ||
            recentBrandSet.has(cKey)
          ) {
            continue;
          }
          seenCandidateIds.add(h.id);
          candidatePool.push({
            ...h,
            usedQuery: candidateQ,
            isRecent: false,
          });
        }
        if (candidatePool.length >= MAX_VISION_CANDIDATES_PER_SCENE * 2) break;
      }

      candidatePool.sort((a, b) => b.score - a.score);

      let scenePaidVisionCalls = 0;
      let sceneTotalChecked = 0;
      for (const cand of candidatePool) {
        if (scenePaidVisionCalls >= MAX_VISION_CANDIDATES_PER_SCENE || sceneTotalChecked >= 12) break;
        const clipKey = `pixabay_video:${cand.id}`;
        if (params.visionVerifyOverride || ((OPENAI_API_KEY || params.visionProxyUrl) && cand.thumbnail)) {
          sceneTotalChecked += 1;
          visionAudit.candidates_evaluated += 1;
          const vRes = await visionVerifyFn({
            clipKey,
            thumbnailUrl: cand.thumbnail,
            sceneContext: sceneCtx,
            talentRegion: region,
            visualIndustry: industry,
            avoidTerms,
          });
          if (vRes.cacheHit) {
            visionAudit.cache_hits += 1;
          } else {
            scenePaidVisionCalls += 1;
            if (vRes.costUsd > 0) visionAudit.api_calls += 1;
          }
          visionAudit.estimated_cost_usd = Number((visionAudit.estimated_cost_usd + vRes.costUsd).toFixed(6));
          if (!vRes.approved) {
            rejectedVisionPixIds.add(cand.id);
            visionAudit.rejected_count += 1;
            if (visionAudit.rejected_samples.length < 10) {
              visionAudit.rejected_samples.push({ clip_key: clipKey, reason_es: vRes.reason_es });
            }
            if (allRejected.length < 10) allRejected.push(`[vision:${clipKey}] ${vRes.reason_es}`);
            continue;
          }
          visionAudit.approved_count += 1;
        }
        usedPixIds.add(cand.id);
        usedPlannedUrls.add(cand.url);
        usedClipKeys.push(clipKey);
        chosenPix = cand;
        break;
      }
    } else {
      allRejected.push('PIXABAY_API_KEY not set in worker environment');
    }

    if (chosenPix) {
      const outName = `scene_${i}.mp4`;
      const norm = await normalizeRemoteVideoToFullHd({
        remoteUrl: chosenPix.url,
        workDir: params.workDir,
        clipsDir,
        jobId: params.jobId,
        outputFileName: outName,
        listenPort,
      });
      if (norm) {
        if (!firstClipLocalPath) firstClipLocalPath = norm.absPath;
        sceneMedia.push({ kind: 'video', src: norm.localUrl , scene_index: i });
        clipUrls.push(norm.localUrl);
        audit.push({
          scene_index: i + 1,
          scene_role: role,
          scene_action_intent: sceneActionIntent,
          action_match_verified: true,
          needs_user_media_review: false,
          narration_excerpt: narrationExcerpt,
          search_query: primaryQuery,
          fallback_queries_tried: queriesTried,
          pixabay_hits_total: totalPixHits,
          pixabay_rejected_reasons: allRejected,
          selected_source: 'pixabay_live',
          selected_candidate: `pixabay#${chosenPix.id} (${chosenPix.tags}) [score=${chosenPix.score}]`,
          final_mp4_clip: outName,
          fallback_reason: chosenPix.usedQuery !== primaryQuery ? `retried_query:${chosenPix.usedQuery}` : null,
        });
        continue;
      }
    }

    // 3) Audited strict-industry + action-matched Mixkit catalog fallback (STRICTLY ZERO DUPLICATES IN SAME REEL!)
    const findActionCatalogPick = (): { url: string; actionVerified: boolean } | null => {
      if (params.disableNetworkCatalogFallback) return null;
      const actionMatchedUnused = semanticCandidates.find((u) => {
        if (usedMixkitUrls.has(u) || usedPlannedUrls.has(u)) return false;
        // Never reuse a catalog clip that this account already used recently (QA blocks it anyway).
        if (recentBrandSet.has(`mixkit:${u}`)) return false;
        const meta = AUDITED_BRIGHT_CLIP_CATALOG.find((c) => c.url === u);
        return Boolean(meta?.actions.includes(sceneActionIntent));
      });
      if (actionMatchedUnused) return { url: actionMatchedUnused, actionVerified: true };
      // v4: NEVER drop an unrelated catalog clip on a phrase (voice/image mismatch). The Reel holds the
      // previous phrase's verified shot with a punch-in instead, and the audit flags the scene for review.
      if (!params.allowUnrelatedCatalogFallback) return null;
      const anyUnused = semanticCandidates.find((u) => !usedMixkitUrls.has(u) && !usedPlannedUrls.has(u));
      if (anyUnused) {
        const meta = AUDITED_BRIGHT_CLIP_CATALOG.find((c) => c.url === anyUnused);
        return { url: anyUnused, actionVerified: Boolean(meta?.actions.includes(sceneActionIntent)) };
      }
      // Pull from full clean LATAM/international non-conflicting audited catalog before EVER repeating!
      const banRel = hasReligiousVisualBanWorker(avoidTerms);
      const wideUnused = AUDITED_BRIGHT_CLIP_CATALOG.find((c) => {
        if (usedMixkitUrls.has(c.url) || usedPlannedUrls.has(c.url)) return false;
        if (region === 'latam' && !c.latam) return false;
        if (banRel && c.industries.length === 1 && c.industries[0] === 'church') return false;
        if (industry === 'church' && !c.industries.includes('church')) return false;
        if (c.industries.length === 1 && c.industries[0] === 'restaurant' && industry !== 'restaurant') return false;
        return true;
      });
      if (wideUnused) {
        return { url: wideUnused.url, actionVerified: wideUnused.actions.includes(sceneActionIntent) };
      }
      return null;
    };
    const mixkitSelection = findActionCatalogPick();
    const mixkitPick = mixkitSelection?.url || null;

    if (mixkitPick) {
      usedMixkitUrls.add(mixkitPick);
      usedPlannedUrls.add(mixkitPick);
      usedClipKeys.push(`mixkit:${mixkitPick}`);
      const cachedNorm = normalizedUrlCache.get(mixkitPick);
      const outName = `scene_${i}.mp4`;
      const norm =
        cachedNorm ||
        (await normalizeRemoteVideoToFullHd({
          remoteUrl: mixkitPick,
          workDir: params.workDir,
          clipsDir,
          jobId: params.jobId,
          outputFileName: outName,
          listenPort,
        }));
      if (norm) {
        normalizedUrlCache.set(mixkitPick, norm);
        if (!firstClipLocalPath) firstClipLocalPath = norm.absPath;
        sceneMedia.push({ kind: 'video', src: norm.localUrl , scene_index: i });
        clipUrls.push(norm.localUrl);
        audit.push({
          scene_index: i + 1,
          scene_role: role,
          scene_action_intent: sceneActionIntent,
          action_match_verified: Boolean(mixkitSelection?.actionVerified),
          needs_user_media_review: !mixkitSelection?.actionVerified,
          narration_excerpt: narrationExcerpt,
          search_query: primaryQuery,
          fallback_queries_tried: queriesTried,
          pixabay_hits_total: totalPixHits,
          pixabay_rejected_reasons: allRejected,
          selected_source: 'audited_catalog',
          selected_candidate: mixkitPick,
          final_mp4_clip: path.basename(norm.absPath),
          fallback_reason: PIXABAY_API_KEY
            ? `no_action_matched_pixabay_hit(${sceneActionIntent})_used_approved_catalog`
            : 'pixabay_key_not_configured_used_audited_catalog',
        });
        continue;
      }
    }

    // 4) Final approved local brand photography fallback (STRICTLY unique per slot!)
    const freshStock = sceneMedia.length === 0 ? approvedBrandPhotos.find((s) => !usedStockFiles.has(s.file)) : undefined;
    if (!freshStock) {
      audit.push({
        scene_index: i + 1,
        scene_role: role,
        scene_action_intent: sceneActionIntent,
        action_match_verified: false,
        needs_user_media_review: true,
        narration_excerpt: narrationExcerpt,
        search_query: primaryQuery,
        fallback_queries_tried: queriesTried,
        pixabay_hits_total: totalPixHits,
        pixabay_rejected_reasons: allRejected,
        selected_source: 'approved_brand_media',
        selected_candidate: '(hold_previous_phrase_shot)',
        final_mp4_clip: 'hold_previous_phrase_shot',
        fallback_reason: 'no_clip_matched_phrase_held_previous_shot_with_punch_in',
      });
      // Do NOT duplicate an already-used photo inside the same reel!
      continue;
    }
    usedStockFiles.add(freshStock.file);
    usedClipKeys.push(`stock_photo:${freshStock.file}`);
    const absStock = path.join(STOCK_DIR, freshStock.file);
    const dataUrl = fs.existsSync(absStock) ? fileToDataUrl(absStock, 'image/jpeg') : '';
    sceneMedia.push({ kind: 'photo', src: dataUrl , scene_index: i });
    audit.push({
      scene_index: i + 1,
      scene_role: role,
      scene_action_intent: sceneActionIntent,
      action_match_verified: false,
      needs_user_media_review: true,
      narration_excerpt: narrationExcerpt,
      search_query: primaryQuery,
      fallback_queries_tried: queriesTried,
      pixabay_hits_total: totalPixHits,
      pixabay_rejected_reasons: allRejected,
      selected_source: 'approved_brand_media',
      selected_candidate: freshStock.file,
      final_mp4_clip: `brand_photo:${freshStock.file}`,
      fallback_reason: `approved_brand_photo_fallback(${sceneActionIntent})_user_may_choose_from_gallery`,
    });
  }

  // 5. Extract a 100% REAL Full HD photographic frame from scene_0 (if video) when no explicit user/cover photo was provided
  let realCoverDataUrl: string | null = coverOverrideDataUrl || params.explicitUserPhotoDataUrl || null;
  if (!realCoverDataUrl && firstClipLocalPath && fs.existsSync(firstClipLocalPath)) {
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

  console.log(
    `[render-worker] Resolved ${sceneMedia.length} unique shots (Full HD 1080x1920) for job=${params.jobId} visualIndustry=${industry} visionCalls=${visionAudit.api_calls} cacheHits=${visionAudit.cache_hits} cost=$${visionAudit.estimated_cost_usd.toFixed(5)}:\n` +
      audit
        .map(
          (a) =>
            `  Shot ${a.scene_index} [${a.scene_role}]: query="${a.search_query}" -> ${a.selected_source} (${a.selected_candidate}) => ${a.final_mp4_clip}${a.fallback_reason ? ` [${a.fallback_reason}]` : ''}`,
        )
        .join('\n'),
  );
  return { clipUrls, sceneMedia, realCoverDataUrl, audit, usedClipKeys, visionAudit };
}

export async function probeMp4Metadata(mp4Path: string): Promise<VideoMetadataProbe> {
  const ffprobeBin = FFMPEG_BIN.replace(/ffmpeg(\.exe)?$/i, 'ffprobe$1');
  try {
    const { stdout } = await execFileAsync(ffprobeBin, [
      '-v', 'error',
      '-show_entries', 'stream=codec_type,codec_name,width,height:format=duration',
      '-of', 'json',
      mp4Path,
    ]);
    const parsed = JSON.parse(String(stdout || '{}'));
    const streams: any[] = Array.isArray(parsed?.streams) ? parsed.streams : [];
    const vStream = streams.find((s) => s.codec_type === 'video') || {};
    const aStream = streams.find((s) => s.codec_type === 'audio') || {};
    const width = Number(vStream.width || 0);
    const height = Number(vStream.height || 0);
    const duration_s = Number((parseFloat(String(parsed?.format?.duration || 0)) || 0).toFixed(2));
    return {
      width,
      height,
      duration_s,
      aspect_ratio: width === 1080 && height === 1920 ? '9:16' : width && height ? `${width}:${height}` : 'unknown',
      codec: String(vStream.codec_name || 'unknown'),
      audio_codec: String(aStream.codec_name || 'none'),
    };
  } catch {
    return { width: 0, height: 0, duration_s: 0, aspect_ratio: 'unknown', codec: 'unknown', audio_codec: 'unknown' };
  }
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
  const guessMime = (p: string) =>
    /\.svg$/i.test(p) ? 'image/svg+xml' : /\.png$/i.test(p) ? 'image/png' : /\.webp$/i.test(p) ? 'image/webp' : 'image/jpeg';

  // Support built-in curated stock paths (e.g. /creative-stock/warehouse.jpg) directly from container assets
  if (clean.startsWith('/creative-stock/')) {
    const safeFile = path.basename(clean);
    const localStock = path.join(STOCK_DIR, safeFile);
    if (fs.existsSync(localStock)) return fileToDataUrl(localStock, guessMime(localStock));
    return null;
  }
  if (clean.startsWith('/images/')) {
    // 1) Check bundled container brand-logos directory FIRST (works in Cloud Run Docker without repo root!)
    const bundledLogo = path.join(BRAND_LOGOS_DIR, path.basename(clean));
    if (fs.existsSync(bundledLogo)) {
      return fileToDataUrl(bundledLogo, guessMime(bundledLogo));
    }
    const repoPublicImg = path.resolve(ROOT_DIR, '..', '..', 'public', clean.replace(/^\//, ''));
    if (fs.existsSync(repoPublicImg)) {
      return fileToDataUrl(repoPublicImg, guessMime(repoPublicImg));
    }
  }
  if (fs.existsSync(clean)) {
    return fileToDataUrl(clean, guessMime(clean));
  }
  const publicBase = String(process.env.CREATIVE_PUBLIC_BASE_URL || '').trim().replace(/\/$/, '');
  const resolvedUrl = clean.startsWith('/images/') && publicBase ? `${publicBase}${clean}` : clean;
  if (!resolvedUrl.startsWith('https://')) return null;
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 10000);
    const res = await fetch(resolvedUrl, { signal: controller.signal });
    clearTimeout(timer);
    if (!res.ok) {
      console.warn(`[render-worker] fetchImageAsDataUrl HTTP ${res.status} for ${resolvedUrl.slice(0, 120)}`);
      return null;
    }
    const ct = res.headers.get('content-type') || guessMime(resolvedUrl);
    const arr = await res.arrayBuffer();
    if (arr.byteLength < 64 || arr.byteLength > 10 * 1024 * 1024) return null;
    return `data:${ct.split(';')[0]};base64,${Buffer.from(arr).toString('base64')}`;
  } catch (err: any) {
    console.warn(`[render-worker] fetchImageAsDataUrl error for ${resolvedUrl.slice(0, 120)}:`, err?.message || err);
    return null;
  }
}

function pickScenePhotos(
  topicText: string,
  customPhotoDataUrl: string | null,
  opts?: { brandIndustry?: string | null; avoidTerms?: string[] | null },
): string[] {
  const hay = topicText.toLowerCase();
  const effInd = resolveEffectiveVisualIndustryWorker(
    detectStrictIndustry(topicText, '', opts),
    opts?.avoidTerms,
  );
  const isChurch = effInd === 'church';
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
    .filter((w) => w.length >= 4 || ['ERP', 'CRM', 'POS'].includes(w.toUpperCase()));
  return Array.from(new Set(words)).slice(0, 14);
}

export function assertWorkerBrandKitIsolation(params: {
  companyId: string;
  brandKitId?: string | null;
  urls: Array<string | null | undefined>;
}): void {
  const safeComp = String(params.companyId || '').trim().replace(/[^a-zA-Z0-9_-]/g, '');
  const safeKit = String(params.brandKitId || '').trim().replace(/[^a-zA-Z0-9_-]/g, '');
  for (const raw of params.urls || []) {
    const clean = String(raw || '').trim();
    if (!clean) continue;
    let pathPart = clean;
    if (/^https?:\/\//i.test(clean)) {
      try {
        pathPart = decodeURIComponent(new URL(clean).pathname);
      } catch {
        continue;
      }
    }
    pathPart = pathPart
      .replace(/^[a-z0-9_-]+:/i, '')
      .replace(/^\/storage\/v1\/object\/(?:public|sign|authenticated)\/[^/]+\//i, '')
      .replace(/^\/+/, '');

    if (pathPart.startsWith('shared/creative-voice-previews/')) {
      throw new Error('CROSS_BRAND_ASSET_BLOCKED: Global shared voice preview path is not allowed.');
    }
    const mKit = pathPart.match(/^([^/]+)\/creative-agent\/brand-kits\/([^/]+)\//i);
    if (mKit) {
      if (safeComp && mKit[1].toLowerCase() !== safeComp.toLowerCase()) {
        throw new Error(`CROSS_BRAND_ASSET_BLOCKED: Cross-tenant asset rejected (${mKit[1]} != ${safeComp}).`);
      }
      if (safeKit && mKit[2].toLowerCase() !== safeKit.toLowerCase()) {
        throw new Error(`CROSS_BRAND_ASSET_BLOCKED: Cross-brand-kit asset rejected (${mKit[2]} != ${safeKit}).`);
      }
      continue;
    }
    const mComp = pathPart.match(/^([^/]+)\/creative-agent\//i);
    if (mComp && safeComp && mComp[1].toLowerCase() !== safeComp.toLowerCase()) {
      throw new Error(`CROSS_BRAND_ASSET_BLOCKED: Cross-tenant asset rejected (${mComp[1]} != ${safeComp}).`);
    }
  }
}

async function uploadAssetFile(params: {
  companyId: string;
  brandKitId?: string | null;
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
    assertWorkerBrandKitIsolation({
      companyId: params.companyId,
      brandKitId: params.brandKitId,
      urls: [params.publicUrl],
    });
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
  const safeKit = String(params.brandKitId || '').trim().replace(/[^a-zA-Z0-9_-]/g, '');
  const objectPath = safeKit
    ? `${params.companyId}/creative-agent/brand-kits/${safeKit}/jobs/${params.jobId}/${Date.now()}_${params.fileName}`
    : `${params.companyId}/creative-agent/${params.jobId}/${Date.now()}_${params.fileName}`;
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
  sceneMediaAudit: SceneMediaAuditEntry[];
  sfxAudit: any[];
  videoMetadata: VideoMetadataProbe;
  usedClipKeys: string[];
  visionAudit: WorkerVisionCostAudit;
  phraseShots: PhraseShot[];
}> {
  const jobId = String(body.job_id || `local_${Date.now()}`).replace(/[^a-zA-Z0-9_-]/g, '');
  const companyId = String(body.company_id || '').trim();
  const brandKit = body.brand_kit || {};
  const brandKitId = String(body.brand_kit_id || brandKit.id || '').trim().replace(/[^a-zA-Z0-9_-]/g, '');
  const safeBrandName = String(brandKit.name || '').trim();
  if (safeBrandName.length < 2 || safeBrandName.toLowerCase() === 'general') {
    throw new Error('MISSING_BRAND_NAME: Falta el nombre real de la empresa o marca en el Brand Kit.');
  }
  const brief = body.brief || {};
  assertWorkerBrandKitIsolation({
    companyId,
    brandKitId,
    urls: [
      brandKit.logo_url,
      brandKit.logo_white_url,
      brandKit.signature_url,
      body.custom_photo_url,
      brief?.workflow_demo?.real_screen_url,
      ...(Array.isArray(body.scene_media_overrides) ? body.scene_media_overrides.map((m: any) => m?.url) : []),
      ...(Array.isArray(brief?.scene_media_overrides) ? brief.scene_media_overrides.map((m: any) => m?.url) : []),
    ],
  });
  const workDir = fs.mkdtempSync(path.join(os.tmpdir(), `creative-reel-${brandKitId || 'kit'}-${jobId}-`));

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

  const briefIndustryText = `${brief.headline || ''} ${brief.subheadline || ''} ${body.topic || ''} ${body.objective || ''} ${body.extra_notes || brief.creative_direction || ''}`;
  const brandFallbackText = `${brandKit.name || ''} ${brandKit.tagline || ''}`;
  const topicComposite = `${briefIndustryText} ${brandFallbackText}`;
  const detectedInd = String(brief.detected_industry || '').trim() || detectStrictIndustry(briefIndustryText, brandFallbackText);
  void detectedInd;
  const rawMood = String(body.music_mood || 'auto').trim().toLowerCase();
  const resolvedMusicMood = !rawMood || rawMood === 'auto' ? 'auto' : rawMood;

  // 1. Studio audio mastering (Commercial SFX library + word-synced cues + voice delivery style + sidechain ducking)
  const audioInputPath = path.join(workDir, 'audio_input.json');
  const audioDir = path.join(workDir, 'audio');
  const creativeFinish =
    body.creative_finish === 'limpio' || body.creative_finish === 'sobrio' || body.creative_finish === 'dinamico_comercial'
      ? body.creative_finish
      : brief?.creative_finish === 'limpio' || brief?.creative_finish === 'sobrio' || brief?.creative_finish === 'dinamico_comercial'
        ? brief.creative_finish
        : body.reel_style === 'editorial_clean_reel'
          ? 'limpio'
          : body.reel_style === 'glass_cards_reel'
            ? 'sobrio'
            : 'dinamico_comercial';
  const voiceStyle =
    body.voice_style === 'conversacional' || body.voice_style === 'sobria' || body.voice_style === 'comercial'
      ? body.voice_style
      : brief?.voice_style || 'comercial';
  const sceneDirectives = Array.isArray(body.scene_directives)
    ? body.scene_directives
    : rawScenes.map((sc: any, idx: number) => ({
        index: sc.index || idx + 1,
        visual_entrance: sc.visual_entrance,
        sfx: sc.sfx,
        motion_cues: sc.motion_cues,
        focus_highlight_mode: sc.focus_highlight_mode,
        focus_highlights: sc.focus_highlights,
      }));
  const motionCues = Array.isArray(body.motion_cues)
    ? body.motion_cues
    : Array.isArray(brief?.motion_cues)
      ? brief.motion_cues
      : [];
  const focusHighlightsFromScenes = sceneDirectives.flatMap((d: any) =>
    d?.focus_highlight_mode === 'off' || !Array.isArray(d?.focus_highlights) ? [] : d.focus_highlights,
  );
  const focusHighlights =
    focusHighlightsFromScenes.length > 0
      ? focusHighlightsFromScenes
      : Array.isArray(body.focus_highlights)
        ? body.focus_highlights
        : Array.isArray(brief?.focus_highlights)
          ? brief.focus_highlights
          : [];
  const ctaSfx = body.cta_sfx || brief?.cta_sfx || null;
  const musicMixVolume =
    typeof body.music_mix_volume === 'number'
      ? body.music_mix_volume
      : typeof brief?.music_mix_volume === 'number'
        ? brief.music_mix_volume
        : null;

  fs.writeFileSync(
    audioInputPath,
    JSON.stringify({
      voice_locale: voiceLocale,
      native_edge_voice: String(body.native_edge_voice || ''),
      native_edge_rate: String(body.native_edge_rate || '+0%'),
      voice_style: voiceStyle,
      creative_finish: creativeFinish,
      scenes: rawScenes,
      scene_directives: sceneDirectives,
      motion_cues: motionCues,
      focus_highlights: focusHighlights,
      cta_sfx: ctaSfx,
      music_mix_volume: musicMixVolume,
      continuous_voice: body.continuous_voice || null,
      pre_synthesized_scenes: Array.isArray(body.pre_synthesized_scenes) ? body.pre_synthesized_scenes : [],
      music_mood: resolvedMusicMood,
      keywords,
      brand_name: safeBrandName,
      pronunciation_rules: Array.isArray(brandKit.pronunciation_rules) ? brandKit.pronunciation_rules : [],
      music_seed: Math.floor(Math.random() * 50) + 1,
    }),
    'utf8',
  );

  const audioDoneAt = Date.now();
  const audioStdout = await execFileAsync(PYTHON_BIN, [AUDIO_SCRIPT, audioInputPath, audioDir], {
    maxBuffer: 10 * 1024 * 1024,
  });
  console.log(`[render-worker] Audio mastered in ${Math.round((Date.now() - audioDoneAt) / 1000)}s: ${String(audioStdout.stdout || '').trim().slice(0, 260)}`);

  const parsedTimings: any = JSON.parse(
    fs.readFileSync(path.join(audioDir, 'timings.json'), 'utf8'),
  );
  const timings: NarrationTimings = parsedTimings;
  const sfxAudit: any[] = Array.isArray(parsedTimings?.sfx_audit) ? parsedTimings.sfx_audit : [];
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
  const sceneMediaOverrides: SceneMediaOverride[] = Array.isArray(body.scene_media_overrides)
    ? body.scene_media_overrides
    : Array.isArray(brief.scene_media_overrides)
      ? brief.scene_media_overrides
      : [];
  const avoidTerms: string[] = Array.isArray(body.avoid_terms)
    ? body.avoid_terms
    : Array.isArray(brief.avoid_terms)
      ? brief.avoid_terms
      : [];

  const rawWorkflowScreenUrl = String(brief?.workflow_demo?.real_screen_url || '').trim() || null;
  const [logoDataUrl, logoWhiteDataUrl, signatureDataUrl, explicitUserPhotoDataUrl, realScreenDataUrl] = await Promise.all([
    fetchImageAsDataUrl(brandKit.logo_url),
    fetchImageAsDataUrl(brandKit.logo_white_url),
    brandKit.signature_url ? fetchImageAsDataUrl(brandKit.signature_url) : Promise.resolve(null),
    fetchImageAsDataUrl(safeExplicitPhotoUrl),
    rawWorkflowScreenUrl ? fetchImageAsDataUrl(rawWorkflowScreenUrl) : Promise.resolve(null),
  ]);
  const effectiveLogoDataUrl = logoDataUrl || logoWhiteDataUrl || null;
  console.log(
    `[render-worker] Brand logo status for "${safeBrandName}": logo_url=${brandKit.logo_url || '(none)'} loaded=${Boolean(effectiveLogoDataUrl)}`,
  );

  // Parse natural width x height of uploaded real screenshot so spotlight zoom/pan aligns pixel-for-pixel!
  const parseDataUrlImageSize = (dataUrl?: string | null): { width: number; height: number } | null => {
    if (!dataUrl || !dataUrl.startsWith('data:image/')) return null;
    try {
      const b64 = dataUrl.slice(dataUrl.indexOf(',') + 1);
      const buf = Buffer.from(b64, 'base64');
      // PNG IHDR
      if (buf.length >= 24 && buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) {
        const w = buf.readUInt32BE(16);
        const h = buf.readUInt32BE(20);
        if (w > 20 && h > 20) return { width: w, height: h };
      }
      // JPEG SOF0/SOF1/SOF2
      if (buf.length >= 12 && buf[0] === 0xff && buf[1] === 0xd8) {
        let pos = 2;
        while (pos + 9 < buf.length) {
          if (buf[pos] !== 0xff) break;
          const marker = buf[pos + 1];
          const segLen = buf.readUInt16BE(pos + 2);
          if (marker === 0xc0 || marker === 0xc1 || marker === 0xc2) {
            const h = buf.readUInt16BE(pos + 5);
            const w = buf.readUInt16BE(pos + 7);
            if (w > 20 && h > 20) return { width: w, height: h };
            break;
          }
          if (segLen < 2) break;
          pos += 2 + segLen;
        }
      }
    } catch {
      // Fallback to 16:9 default inside renderer
    }
    return null;
  };
  const realScreenSize = parseDataUrlImageSize(realScreenDataUrl);

  // SINGLE-COPY DASHBOARD RULE: when user uploaded a real product capture (realScreenDataUrl)
  // without explicitly pinning it to Scene 1 ('opening' / slot 1), do NOT duplicate that screenshot
  // as the opening background photo — let Scenes 1-2 show real human video and show ONE crisp copy in the Demo Stage!
  const openingExplicitlyUsesScreen = sceneMediaOverrides.some(
    (m) => (m.slot === 'opening' || Number(m.slot) === 1) && m.url === rawWorkflowScreenUrl,
  );
  const bgExplicitPhotoForScenes =
    realScreenDataUrl && safeExplicitPhotoUrl && safeExplicitPhotoUrl === rawWorkflowScreenUrl && !openingExplicitlyUsesScreen
      ? null
      : explicitUserPhotoDataUrl;

  const desiredAudioDurS = Number(timings?.total_duration || body.duration_seconds || brief?.duration_seconds || 15);
  // v4: exactly ONE verified media per spoken phrase. Agile pacing now comes from phrase-locked cuts +
  // punch-in sub-shots of the SAME clip (timings.shot_plan), never from extra clips of other phrases.
  void desiredAudioDurS;
  const agileShotCount = Math.max(1, rawScenes.length);
  const recentBrandClipKeys: string[] = Array.isArray(body.recent_brand_clip_keys)
    ? body.recent_brand_clip_keys.map(String).filter(Boolean)
    : [];
  const edgeVisionAudit: WorkerVisionCostAudit | null =
    body.edge_vision_audit && typeof body.edge_vision_audit === 'object'
      ? body.edge_vision_audit
      : brief?.vision_audit && typeof brief.vision_audit === 'object'
        ? brief.vision_audit
        : null;

  const clipResult = await resolveMovingVideoClips({
    workDir,
    jobId,
    topicText: briefIndustryText,
    brandFallbackText,
    brandIndustry: brandKit.industry || null,
    brandVisualKeywords: Array.isArray(brandKit.visual_keywords) ? brandKit.visual_keywords : null,
    recentBrandClipKeys,
    initialVisionAudit: edgeVisionAudit,
    scenes: rawScenes,
    videoTags,
    targetCount: agileShotCount,
    talentRegion,
    strictHispanicOnly: Boolean(
      body.strict_hispanic_only ??
        requiresStrictHispanicWorker(String(body.extra_notes || brief.creative_direction || ''), brandKit.visual_keywords),
    ),
    creativeDirection: String(body.extra_notes || brief.creative_direction || ''),
    avoidTerms,
    explicitUserPhotoDataUrl: bgExplicitPhotoForScenes,
    explicitUserPhotoLabel: bgExplicitPhotoForScenes && safeExplicitPhotoUrl ? path.basename(safeExplicitPhotoUrl) : null,
    sceneMediaOverrides,
    listenPort: Number(body._listen_port) || PORT,
    pixabaySearchOverride: typeof body._pixabay_search_override === 'function' ? body._pixabay_search_override : undefined,
    visionVerifyOverride: typeof body._vision_verify_override === 'function' ? body._vision_verify_override : undefined,
    visionProxyUrl: typeof body.callback_url === 'string' && body.callback_url.startsWith('https://') ? body.callback_url : null,
    disableNetworkCatalogFallback: Boolean(body._disable_network_catalog_fallback),
  });
  const videoClipUrls = clipResult.clipUrls;
  const sceneMedia = clipResult.sceneMedia;
  // ALWAYS prefer real frame extracted from the Reel video (or user's own uploaded/assigned photo) — NEVER synthetic AI portraits!
  const heroCoverPhotoDataUrl = clipResult.realCoverDataUrl || explicitUserPhotoDataUrl;
  const photoDataUrls = pickScenePhotos(topicComposite, heroCoverPhotoDataUrl, {
    brandIndustry: brandKit.industry || null,
    avoidTerms,
  });

  const hookArr = Array.isArray(brief?.reel_script?.hook_overlay) ? brief.reel_script.hook_overlay : [];
  const headline = String(brief.headline || brandKit.name || 'Control total').slice(0, 72);

  const rawDemo = brief?.workflow_demo && typeof brief.workflow_demo === 'object' ? brief.workflow_demo : null;
  // Build per-scene real product capture map (data URL + natural dimensions) so RealScreenSpotlightStage:
  // 1) switches seamlessly to EACH scene's own assigned capture,
  // 2) NEVER bleeds over intervening real-people video/photo scenes (e.g. Scene 4),
  // 3) zooms & highlights interactive regions inside EVERY capture scene synced to what the voice says!
  const realScreenSceneIndices: number[] = [];
  const captureUrlByScene = new Map<number, { url: string; label?: string }>();
  const isImageCaptureUrl = (u?: string | null) =>
    Boolean(u && /^https?:\/\//i.test(u) && !/\.(mp4|webm|mov)(\?|$)/i.test(u));

  for (const ov of sceneMediaOverrides) {
    const looksLikeCapture =
      ov.url === rawWorkflowScreenUrl ||
      /captura|screen|dashboard|panel|mando|app|ios|web_desktop|web_mobile|ui/i.test(`${ov.label || ''} ${ov.url || ''}`);
    if (ov.media_type === 'image' && isImageCaptureUrl(ov.url) && looksLikeCapture) {
      const sNum =
        typeof ov.slot === 'number'
          ? ov.slot
          : /^\d+$/.test(String(ov.slot || ''))
            ? Number(ov.slot)
            : ov.slot === 'opening'
              ? 1
              : ov.slot === 'closing'
                ? Math.max(1, rawScenes.length)
                : Math.min(Math.max(1, rawScenes.length - 1), 3);
      if (sNum >= 1 && !captureUrlByScene.has(sNum)) {
        captureUrlByScene.set(sNum, { url: ov.url, label: ov.label });
      }
    }
  }
  rawScenes.forEach((sc: any, idx: number) => {
    const sNum = Number(sc?.index) || idx + 1;
    if (captureUrlByScene.has(sNum)) return;
    const pUrl = String(sc?.planned_media?.url || '').trim();
    const isRealCapScene =
      sc?.media_requirement === 'real_screen_capture' ||
      pUrl === rawWorkflowScreenUrl ||
      (sc?.planned_media?.source === 'user_assigned_media' &&
        isImageCaptureUrl(pUrl) &&
        /\/captures\/|captura|panel|mando|calendario|asistencia|dashboard|ios-/i.test(`${sc?.planned_media?.label || ''} ${pUrl}`));
    if (isRealCapScene && isImageCaptureUrl(pUrl)) {
      captureUrlByScene.set(sNum, { url: pUrl, label: String(sc?.planned_media?.label || '').trim() || undefined });
    }
  });
  if (captureUrlByScene.size === 0 && realScreenDataUrl && rawWorkflowScreenUrl && rawScenes.length >= 3) {
    captureUrlByScene.set(Math.min(rawScenes.length - 1, 3), { url: rawWorkflowScreenUrl });
  }

  const realScreenByScene: Record<string, { data_url: string; width: number; height: number; label?: string }> = {};
  const uniqueExtraCaptureUrls = Array.from(
    new Set(
      Array.from(captureUrlByScene.values())
        .map((e) => e.url)
        .filter((u) => u && u !== rawWorkflowScreenUrl),
    ),
  );
  const fetchedExtraByUrl = new Map<string, string | null>();
  if (uniqueExtraCaptureUrls.length > 0) {
    const extraDataUrls = await Promise.all(uniqueExtraCaptureUrls.map((u) => fetchImageAsDataUrl(u)));
    uniqueExtraCaptureUrls.forEach((u, i) => fetchedExtraByUrl.set(u, extraDataUrls[i]));
  }
  for (const [sNum, entry] of Array.from(captureUrlByScene.entries()).sort((a, b) => a[0] - b[0])) {
    const dataUrl = entry.url === rawWorkflowScreenUrl ? realScreenDataUrl : fetchedExtraByUrl.get(entry.url) || null;
    if (!dataUrl) continue;
    const sz = parseDataUrlImageSize(dataUrl) || realScreenSize || { width: 1600, height: 757 };
    realScreenByScene[String(sNum)] = {
      data_url: dataUrl,
      width: sz.width,
      height: sz.height,
      ...(entry.label ? { label: entry.label } : {}),
    };
    if (!realScreenSceneIndices.includes(sNum)) realScreenSceneIndices.push(sNum);
  }
  const primaryFallbackScreenDataUrl =
    realScreenDataUrl || Object.values(realScreenByScene)[0]?.data_url || null;
  const primaryFallbackScreenSize =
    realScreenSize ||
    (Object.values(realScreenByScene)[0]
      ? { width: Object.values(realScreenByScene)[0].width, height: Object.values(realScreenByScene)[0].height }
      : null);

  const workflowDemo: ReelWorkflowDemoProps | undefined = rawDemo
    ? {
        opening_context_label: String(rawDemo.opening_context_label || 'SITUACIÓN REAL').slice(0, 36),
        opening_message: String(rawDemo.opening_message || headline).slice(0, 68),
        demo_badge: String(rawDemo.demo_badge || `ASÍ LO RESUELVE ${safeBrandName.toUpperCase()}`).slice(0, 42),
        demo_title: String(rawDemo.demo_title || 'Cómo funciona paso a paso').slice(0, 52),
        steps: Array.isArray(rawDemo.steps)
          ? rawDemo.steps.slice(0, 3).map((st: any, idx: number) => ({
              label: String(st?.label || `Paso ${idx + 1}`).slice(0, 42),
              detail: String(st?.detail || '').slice(0, 62),
              status_badge: String(st?.status_badge || 'Listo').slice(0, 22),
            }))
          : [],
        approved_stat:
          rawDemo.approved_stat && rawDemo.approved_stat.label && rawDemo.approved_stat.value
            ? {
                label: String(rawDemo.approved_stat.label).slice(0, 34),
                value: String(rawDemo.approved_stat.value).slice(0, 18),
              }
            : null,
        real_screen_data_url: primaryFallbackScreenDataUrl,
        real_screen_size: primaryFallbackScreenSize,
        real_screen_scene_indices: realScreenSceneIndices.length > 0 ? realScreenSceneIndices : null,
        real_screen_by_scene: Object.keys(realScreenByScene).length > 0 ? realScreenByScene : null,
        ...(brief?.avoid_illustrated_demo || rawDemo.avoid_illustrated_demo || sceneMediaOverrides.some((m) => m.media_type === 'video' && (m.slot === 'development' || Number(m.slot) >= 2))
          ? { avoid_illustrated_demo: true }
          : {}),
      }
    : undefined;

  const inputProps: ReelCompositionProps = {
    brand: {
      id: brandKitId || null,
      name: safeBrandName,
      primary_color: /^#[0-9a-f]{6}$/i.test(String(brandKit.primary_color || '')) ? brandKit.primary_color : '#0176D3',
      secondary_color: /^#[0-9a-f]{6}$/i.test(String(brandKit.secondary_color || '')) ? brandKit.secondary_color : '#032D60',
      accent_color: /^#[0-9a-f]{6}$/i.test(String(brandKit.accent_color || '')) ? brandKit.accent_color : '#EEF5FC',
      gradient_end_color: /^#[0-9a-f]{6}$/i.test(String(brandKit.gradient_end_color || '')) ? brandKit.gradient_end_color : '',
      website_domain: String(brandKit.website_domain || '').trim().slice(0, 80),
      industry: String(brandKit.industry || '').trim().slice(0, 40),
      font_family: String(brandKit.font_family || 'Plus Jakarta Sans').slice(0, 60),
      language: String(brandKit.language || 'es').slice(0, 8),
      country: String(brandKit.country || '').slice(0, 64),
      logo_data_url: effectiveLogoDataUrl,
      logo_white_data_url: logoWhiteDataUrl,
      signature_data_url: signatureDataUrl,
      tagline: brandKit.tagline || '',
      default_cta: String(brandKit.default_cta || 'Solicite una demo'),
    },
    kicker: String(brief.kicker || safeBrandName).slice(0, 30),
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
    sceneMedia,
    workflowDemo,
    creativeFinish,
    sceneDirectives,
    motionCues,
    focusHighlights,
    reelStyle:
      body.reel_style === 'editorial_clean_reel' ||
      body.reel_style === 'glass_cards_reel' ||
      body.reel_style === 'cinema_kpi_reel' ||
      body.reel_style === 'executive_tablet_reel'
        ? body.reel_style
        : creativeFinish === 'limpio'
          ? 'editorial_clean_reel'
          : creativeFinish === 'sobrio'
            ? 'glass_cards_reel'
            : 'executive_focus_reel',
    logoPosition,
    logoScale,
    timings,
  };

  if (!fs.existsSync(BUNDLE_DIR)) {
    throw new Error('Remotion bundle missing at dist-remotion. Run npm run bundle first.');
  }

  // 3. Render true Full HD 1080x1920 video (muted, scale: 1) + 1080x1920 cover still via Remotion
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
    scale: 1,
    imageFormat: 'jpeg',
    jpegQuality: 92,
    pixelFormat: 'yuv420p',
    crf: 20,
    x264Preset: 'veryfast',
    outputLocation: rawVideoPath,
    inputProps: inputProps as unknown as Record<string, unknown>,
    muted: true,
    concurrency: Number(process.env.RENDER_CONCURRENCY || 2),
    browserExecutable: BROWSER_EXEC,
    chromiumOptions: { disableWebSecurity: true },
  });
  console.log(`[render-worker] renderMedia finished in ${Math.round((Date.now() - renderStartedAt) / 1000)}s (${composition.durationInFrames} frames @ 1080x1920 Full HD, style=${inputProps.reelStyle})`);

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

  // 4. Mux Full HD 1080x1920 video + -14 LUFS AAC audio, then prepend 0.9s luminous real-photo cover + 0.3s fade (Frame 0 = Full HD Cover!)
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
      '[0:v]scale=1080:1920,format=yuv420p,setsar=1,fps=30,settb=1/30[c];[1:v]scale=1080:1920,format=yuv420p,setsar=1,fps=30,settb=1/30[m];[c][m]xfade=transition=fade:duration=0.3:offset=0.9,format=yuv420p[v];[1:a]aresample=48000,adelay=900|900[a]',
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

  const targetDurationS = Number(body.duration_seconds || brief?.duration_seconds || 15);
  const rawProbeMeta = await probeMp4Metadata(finalOut);
  const videoMetadata = { ...rawProbeMeta, target_duration_s: targetDurationS };
  console.log(
    `[render-worker] ffprobe verified output: ${videoMetadata.width}x${videoMetadata.height} (${videoMetadata.aspect_ratio}) duration=${videoMetadata.duration_s}s (target=${targetDurationS}s) video=${videoMetadata.codec} audio=${videoMetadata.audio_codec}`,
  );

  return {
    mp4Path: finalOut,
    coverPath,
    durationS: videoMetadata.duration_s || Number((timings.total_duration + (finalOut === finalMp4Path ? 0.9 : 0)).toFixed(2)),
    workDir,
    sceneMediaAudit: clipResult.audit,
    sfxAudit,
    videoMetadata,
    usedClipKeys: clipResult.usedClipKeys,
    visionAudit: clipResult.visionAudit,
    phraseShots: buildPhraseShotsFromTimings(timings, finalOut === finalMp4Path ? 0.9 : 0, clipResult.audit),
  };
}

export interface PhraseShot {
  n: number;
  scene_index: number;
  phrase: string;
  /** Second (in the FINAL mp4) at the middle of the phrase, where the QA frame is sampled. */
  sample_s: number;
  media_label: string;
}

export interface PhraseMatchRow {
  n: number;
  phrase: string;
  seen_es: string;
  matches: boolean | null;
  media_label: string;
}

/** One QA sample per spoken phrase (middle of the phrase), shifted by the intro cover if any. */
export function buildPhraseShotsFromTimings(
  timings: { offset?: number; end_from_s?: number; sentences?: Array<{ index: number; text: string; start: number; end: number }> } | null,
  introShiftS: number,
  audit?: SceneMediaAuditEntry[],
): PhraseShot[] {
  const off = Number(timings?.offset ?? 0.25);
  const endS = Number(timings?.end_from_s ?? Number.POSITIVE_INFINITY);
  const sents = Array.isArray(timings?.sentences) ? timings!.sentences : [];
  return sents
    .filter((s) => String(s?.text || '').trim() && off + Number(s.start) < endS - 0.4)
    .slice(0, 16)
    .map((s, k) => {
      const a = Number(s.start) + off;
      const b = Math.min(Number(s.end) + off, endS);
      const au = (audit || []).find((x) => x.scene_index === Number(s.index) + 1);
      return {
        n: k + 1,
        scene_index: Number(s.index),
        phrase: String(s.text).trim(),
        sample_s: Number((introShiftS + a + Math.max(0.3, (b - a) * 0.5)).toFixed(2)),
        media_label: au ? `${au.selected_source}: ${String(au.selected_candidate || '').slice(0, 80)}` : '',
      };
    });
}

/**
 * v4 VOICE/IMAGE MATCH QA: samples one real frame of the final MP4 in the middle of EACH spoken phrase,
 * and asks Vision whether that frame illustrates the phrase. Any mismatch BLOCKS delivery.
 */
async function auditPhraseFramesWithVision(params: {
  mp4Path: string;
  outDir: string;
  shots: PhraseShot[];
  brandName: string;
  visionProxyUrl?: string | null;
}): Promise<{ evaluated: boolean; rows: PhraseMatchRow[]; cost_usd: number }> {
  const rows: PhraseMatchRow[] = params.shots.map((s) => ({ n: s.n, phrase: s.phrase, seen_es: '', matches: null, media_label: s.media_label }));
  const canUseProxy = !OPENAI_API_KEY && Boolean(params.visionProxyUrl && params.visionProxyUrl.startsWith('https://') && WORKER_SECRET);
  if (params.shots.length === 0 || (!OPENAI_API_KEY && !canUseProxy)) return { evaluated: false, rows, cost_usd: 0 };
  try {
    fs.mkdirSync(params.outDir, { recursive: true });
    for (const s of params.shots) {
      await execFileAsync(FFMPEG_BIN, [
        '-y', '-v', 'error', '-ss', String(s.sample_s), '-i', params.mp4Path, '-frames:v', '1',
        '-vf', 'scale=270:480', '-q:v', '3', path.join(params.outDir, `pf_${String(s.n).padStart(2, '0')}.jpg`),
      ]);
    }
    const cols = 4;
    const rowsN = Math.max(1, Math.ceil(params.shots.length / cols));
    const sheetPath = path.join(params.outDir, 'phrase_sheet.jpg');
    await execFileAsync(FFMPEG_BIN, [
      '-y', '-v', 'error', '-framerate', '1', '-start_number', '1', '-i', path.join(params.outDir, 'pf_%02d.jpg'),
      '-vf', `tile=${cols}x${rowsN}:padding=6:color=white`, '-frames:v', '1', '-q:v', '3', sheetPath,
    ]);
    if (!fs.existsSync(sheetPath)) return { evaluated: false, rows, cost_usd: 0 };
    const dataUrl = `data:image/jpeg;base64,${fs.readFileSync(sheetPath).toString('base64')}`;
    const prompt = [
      'Eres auditor de correspondencia VOZ-IMAGEN para Reels comerciales 9:16.',
      `La imagen es una cuadrícula de ${params.shots.length} cuadros (de izquierda a derecha, de arriba a abajo). Cada cuadro se tomó exactamente en el punto medio mientras la voz decía la frase indicada:`,
      ...params.shots.map((s) => `Cuadro ${s.n}: «${s.phrase}»`),
      `Ignora subtítulos, logos y textos sobrepuestos; evalúa la TOMA principal (o pantalla de app).`,
      `- Una captura real de la plataforma/app o sitio web oficial de "${params.brandName}" (pantalla de software, calendario, chat, panel, tablero o vista móvil/escritorio del producto) COINCIDE (matches=true) con cualquier frase sobre el producto, plataforma, servicio, automatización, reservas, turnos o control.`,
      `- En frases de apertura, pregunta o dolor cotidiano de CUALQUIER industria (mensajes, WhatsApp, llamadas, citas, reservas, clientes, entregas, ventas, turnos, organización, tiempo o servicio), una persona real usando su celular, tablet, dispositivo táctil o computadora, atendiendo clientes o coordinando en el entorno de su negocio COINCIDE (matches=true); NO exijas ver íconos de apps específicas ni elementos literales imposibles.`,
      `- En frases comerciales, de beneficio, metáfora, resultado o cierre/CTA (ej. "todo bajo control", "sabor artesanal", "protege tu patrimonio", "resultados predecibles", "agenda hoy", "prueba gratis"), un B-roll limpio de personas reales del rubro (equipo colaborando, profesional/cliente sonriendo, familia feliz, atención al cliente, o pantalla de cierre con CTA) COINCIDE (matches=true).`,
      `- Marca matches=false ÚNICAMENTE si la toma es claramente ajena o contradictoria con la frase y el negocio: hojas de números/documentos impresos de fondo, aula escolar ajena, mascarillas quirúrgicas, persona totalmente de espaldas sin rostro, rubro claramente opuesto (ej. montacargas para oficina o restaurante para clínica), sala vacía o un objeto abstracto sin relación.`,
      'Para CADA cuadro: describe en seen_es lo que realmente se ve (máx 12 palabras) y devuelve matches=true o matches=false.',
      'Responde SOLO JSON: {"frames":[{"n":1,"seen_es":"...","matches":true}]}',
    ].join(String.fromCharCode(10));
    let parsed: any = null;
    let costUsd = 0;
    if (canUseProxy && params.visionProxyUrl) {
      const pRes = await fetch(params.visionProxyUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-creative-worker-secret': WORKER_SECRET },
        body: JSON.stringify({ action: 'worker_vision_eval', kind: 'qa_phrase_frames', sheet_data_url: dataUrl, prompt }),
      });
      if (!pRes.ok) return { evaluated: false, rows, cost_usd: 0 };
      parsed = await pRes.json();
      if (!parsed?.evaluated) return { evaluated: false, rows, cost_usd: 0 };
      costUsd = Number(parsed?.cost_usd || 0);
    } else {
      const resp = await fetch('https://api.openai.com/v1/chat/completions', {
        method: 'POST',
        headers: { Authorization: `Bearer ${OPENAI_API_KEY}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          model: 'gpt-4o',
          temperature: 0,
          max_tokens: 700,
          response_format: { type: 'json_object' },
          messages: [{ role: 'user', content: [{ type: 'text', text: prompt }, { type: 'image_url', image_url: { url: dataUrl, detail: 'high' } }] }],
        }),
      });
      if (!resp.ok) return { evaluated: false, rows, cost_usd: 0 };
      const payload: any = await resp.json();
      parsed = JSON.parse(String(payload?.choices?.[0]?.message?.content || '{}'));
      costUsd = Number(((Number(payload?.usage?.prompt_tokens || 1200) * 2.5 + Number(payload?.usage?.completion_tokens || 200) * 10) / 1_000_000).toFixed(6));
    }
    const frames: any[] = Array.isArray(parsed?.frames) ? parsed.frames : [];
    if (frames.length === 0) return { evaluated: false, rows, cost_usd: costUsd };
    for (const f of frames) {
      const r = rows.find((x) => x.n === Number(f?.n));
      if (!r) continue;
      r.seen_es = String(f?.seen_es || '').slice(0, 120);
      r.matches = f?.matches === true ? true : f?.matches === false ? false : null;
    }
    return { evaluated: true, rows, cost_usd: costUsd };
  } catch (err: any) {
    console.warn('[render-worker] Phrase/frame Vision QA skipped:', err?.message || err);
    return { evaluated: false, rows, cost_usd: 0 };
  }
}

export interface PostRenderQaReport {
  passed: boolean;
  score: number;
  spanish_summary: string;
  blocking_reasons_es: string[];
  warnings_es: string[];
  checks: Array<{ id: string; label: string; ok: boolean; detail: string }>;
  metrics: Record<string, any>;
  frame_paths: string[];
  contact_sheet_path: string | null;
  contact_sheet_url?: string | null;
  /** v4: phrase | what is seen | matches? — one row per spoken phrase of the final MP4. */
  phrase_match_table?: PhraseMatchRow[];
  vision_qa: {
    evaluated: boolean;
    approved: boolean;
    score: number | null;
    reasons_es: string[];
    cost_usd: number;
  };
  cost_summary: {
    total_vision_cost_usd: number;
    clip_checks_cost_usd: number;
    qa_sheet_cost_usd: number;
    cache_hits: number;
    api_calls: number;
  };
  attempts: number;
}

const VISION_QA_SHEET_COST_USD = 0.0018;

async function auditContactSheetWithVision(params: {
  sheetPath: string;
  brandName: string;
  websiteDomain?: string;
  approvedHeadline?: string;
  exactCta: string;
  hasSignature: boolean;
  hasRealScreen: boolean;
  brandHasRealCaptures?: boolean;
  strictHispanicOnly?: boolean;
  allScenesPreviewLocked?: boolean;
  avoidTerms: string[];
  visionProxyUrl?: string | null;
}): Promise<{ evaluated: boolean; approved: boolean; score: number | null; blocking_es: string[]; warnings_es: string[]; cost_usd: number }> {
  if (!fs.existsSync(params.sheetPath)) {
    return { evaluated: false, approved: true, score: null, blocking_es: [], warnings_es: [], cost_usd: 0 };
  }
  const canUseProxy = !OPENAI_API_KEY && Boolean(params.visionProxyUrl && params.visionProxyUrl.startsWith('https://') && WORKER_SECRET);
  if (!OPENAI_API_KEY && !canUseProxy) {
    return { evaluated: false, approved: true, score: null, blocking_es: [], warnings_es: [], cost_usd: 0 };
  }
  try {
    const buf = fs.readFileSync(params.sheetPath);
    const dataUrl = `data:image/jpeg;base64,${buf.toString('base64')}`;
    const avoidClause =
      params.avoidTerms.length > 0
        ? `Elementos visuales y términos prohibidos por el cliente ("Qué evitar"): ${params.avoidTerms.join(', ')}.`
        : 'Sin exclusiones adicionales declaradas.';
    const approvedTopicNote = params.approvedHeadline
      ? `Titular/tema APROBADO por el cliente (NO lo rechaces ni lo confundas con elementos prohibidos): "${params.approvedHeadline}".`
      : '';
    const hispanicClause = params.allScenesPreviewLocked
      ? 'TALENTO APROBADO EN VISTA PREVIA: Todas las tomas ya pasaron auditoría de casting hispano y fueron aprobadas explícitamente por el usuario en Vista Previa; NO repruebes el video por conjeturas subjetivas sobre etnia en miniaturas pequeñas de la hoja de contacto.'
      : params.strictHispanicOnly
        ? 'TALENTO HISPANO ESTRICTO (OBLIGATORIO): El formulario exigió "solo personas hispanas". CADA persona visible en los cuadros 1–7 debe lucir coherente con Latinoamérica/hispanos (recuerda que en Latinoamérica existe amplia diversidad de tonos de piel; NO rechaces a personas latinoamericanas de piel clara ni en planos medios si lucen coherentes con Latinoamérica). Si ves personas asiáticas orientales/sudeste asiático, aulas extranjeras o modelos claramente nórdicos/escandinavos rubios de ojos azules, DEBES REPROBAR (approved=false, score <= 75).'
        : 'Personas reales y coherentes con el mercado del cliente.';
    const captureClause = params.hasRealScreen
      ? 'Captura real del producto: SÍ — el compositor cargó e integró la captura REAL auténtica del Brand Kit del cliente (JAMÁS renderiza mockups genéricos falsos cuando hasRealScreen=true). PROHIBIDO reportar "captura genérica falsa" sobre una pantalla móvil o web visible. Si la captura dura una sola escena (2–3 s) y no coincidió justo con uno de los 8 instantes muestreados, NO repruebes por ausencia de captura real porque ya fue validada determinísticamente.'
      : params.brandHasRealCaptures
        ? 'Captura real del producto: SÍ — el Brand Kit tiene capturas reales y AL MENOS 1 cuadro del cuerpo (cuadros 2–7) DEBE mostrar la interfaz real de la app/plataforma con foco/zoom legible. Si NO aparece ninguna captura real del producto en cuadros 2–7, REPRUEBA (approved=false, score <= 78).'
        : 'Captura real del producto: NO (PROHIBIDO mostrar teléfonos genéricos falsos o tarjetas "Paso 1/2/3").';

    const domainNote = params.websiteDomain
      ? `Dominio web oficial permitido en portada y cierre: "${params.websiteDomain}" (URL web válida del Brand Kit; NUNCA la reportes como nombre de marca mal escrito).`
      : '';
    const prompt = [
      'Eres un auditor ESTRICTO de calidad visual para Reels comerciales 9:16 (sin permisividad).',
      'Recibes una hoja de contacto 4x2 con 8 fotogramas reales del reel exportado (cuadro 1 = portada, cuadros 2-7 = cuerpo, cuadro 8 = cierre).',
      `Nombre exacto de marca ("${params.brandName}") y CTA ("${params.exactCta}"): AMBOS ya fueron validados programáticamente antes de renderizar (portada cuadro 1, subtítulos y cierre cuadro 8). Verifica visualmente que logo y botón CTA sean legibles y sin cortes ni solapamientos; NO reportes falsos positivos de lectura OCR sobre ortografía de marca, mayúsculas/minúsculas, tildes, saltos de línea o la flecha "→" del botón.`,
      domainNote,
      approvedTopicNote,
      hispanicClause,
      `Firma gráfica esperada en el cierre: ${params.hasSignature ? 'SÍ (debe verse logo + firma)' : 'NO (NO debe inventarse ninguna firma)'}.`,
      captureClause,
      'IMPORTANTE SOBRE CAPTURAS REALES DEL PRODUCTO: Cuando un cuadro muestre una captura real del software, app móvil o sitio web oficial subida/registrada por el propio cliente (dentro de un teléfono o monitor de demostración), TODOS los textos internos, titulares, slogans y botones propios de esa interfaz (incluyendo texto en inglés o palabras como "spreadsheets" en un slogan de marca) son UI auténtica del producto; JAMÁS los reportes como infracción de "Qué evitar" ni como "idioma extranjero" (esas restricciones aplican ÚNICAMENTE a fotos/videos stock, escenarios, vestuario, personas y subtítulos/guion).',
      avoidClause,
      'Evalúa visualmente CADA UNO de los 8 cuadros y responde SOLO JSON válido:',
      '{"approved": true|false, "score": 0..100, "blocking_es": ["..."], "warnings_es": ["..."]}',
      'REPRUEBA (approved=false, score <= 78) y explica en español claro (indicando el número de cuadro) si detectas CUALQUIERA de estos defectos visibles:',
      '- Render 3D, maniquí, figura plástica, CGI, caricatura, ilustración, vector o manos sueltas sin personas reales.',
      params.allScenesPreviewLocked
        ? ''
        : '- Persona principal vista DE ESPALDAS o mostrando la nuca en cuadros de cuerpo (2–7) sin rostro visible.',
      '- Aula escolar / pizarra, personas con mascarillas quirúrgicas/COVID, o documentos/hojas de números/hojas de cálculo impresas en papel o Excel como fondo stock (NO aplica a capturas reales de la app/web del cliente).',
      params.allScenesPreviewLocked
        ? ''
        : '- Personas claramente NO hispanas cuando se pidió "solo personas hispanas".',
      '- Palabras pegadas sin espacio en el karaoke (ej. "conseguimientocercano") o textos severamente encimados/ilegibles.',
      '- Clip idéntico repetido en cuadros no consecutivos, o aparición visual evidente de un elemento prohibido de "Qué evitar" en fotos/videos stock o subtítulos (EXCEPCIÓN ABSOLUTA: cualquier palabra, slogan o texto en español o inglés que aparezca DENTRO de una captura real de software/app/sitio web del cliente dentro del celular o pantalla demo está 100% PERMITIDO y JAMÁS debe reprobarse).',
      params.hasRealScreen
        ? ''
        : '- Pantalla genérica falsa ("Paso 1/2/3" o celular inventado) cuando NO hay captura real, o ausencia total de captura real cuando el Brand Kit sí la tiene.',
      '- Cuadros intermedios negros o corruptos.',
      'Solo si TODOS los cuadros pasan limpiamente sin ninguno de estos fallos, responde approved=true y score entre 90 y 100.',
    ].filter(Boolean).join('\n');

    if (canUseProxy && params.visionProxyUrl) {
      const pCtrl = new AbortController();
      const pTimer = setTimeout(() => pCtrl.abort(), 24_000);
      const pRes = await fetch(params.visionProxyUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-creative-worker-secret': WORKER_SECRET,
        },
        body: JSON.stringify({
          action: 'worker_vision_eval',
          kind: 'qa_contact_sheet',
          sheet_data_url: dataUrl,
          prompt,
        }),
        signal: pCtrl.signal,
      });
      clearTimeout(pTimer);
      if (pRes.ok) {
        const pj: any = await pRes.json();
        return {
          evaluated: Boolean(pj?.evaluated),
          approved: pj?.approved !== false,
          score: typeof pj?.score === 'number' ? pj.score : null,
          blocking_es: Array.isArray(pj?.blocking_es) ? pj.blocking_es : [],
          warnings_es: Array.isArray(pj?.warnings_es) ? pj.warnings_es : [],
          cost_usd: Number(pj?.cost_usd || 0),
        };
      }
      return { evaluated: false, approved: true, score: null, blocking_es: [], warnings_es: [], cost_usd: 0 };
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 22_000);
    const resp = await fetch('https://api.openai.com/v1/chat/completions', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${OPENAI_API_KEY}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        model: 'gpt-4o',
        temperature: 0,
        max_tokens: 340,
        response_format: { type: 'json_object' },
        messages: [
          {
            role: 'user',
            content: [
              { type: 'text', text: prompt },
              { type: 'image_url', image_url: { url: dataUrl, detail: 'high' } },
            ],
          },
        ],
      }),
      signal: controller.signal,
    });
    clearTimeout(timer);
    if (!resp.ok) {
      return { evaluated: false, approved: true, score: null, blocking_es: [], warnings_es: [], cost_usd: 0 };
    }
    const payload = await resp.json();
    const content = String(payload?.choices?.[0]?.message?.content || '{}');
    const parsed = JSON.parse(content);
    const approved = parsed?.approved !== false;
    const scoreVal = typeof parsed?.score === 'number' && Number.isFinite(parsed.score)
      ? Math.max(0, Math.min(100, Math.round(parsed.score)))
      : approved ? 92 : 55;
    const blocking = Array.isArray(parsed?.blocking_es)
      ? parsed.blocking_es.map((x: any) => String(x || '').trim()).filter(Boolean).slice(0, 6)
      : [];
    const warnings = Array.isArray(parsed?.warnings_es)
      ? parsed.warnings_es.map((x: any) => String(x || '').trim()).filter(Boolean).slice(0, 4)
      : [];
    const pt = Number(payload?.usage?.prompt_tokens || 1200);
    const ct = Number(payload?.usage?.completion_tokens || 140);
    const exactCost = Number((((pt / 1_000_000) * 2.5) + ((ct / 1_000_000) * 10.0)).toFixed(6));
    return {
      evaluated: true,
      approved: approved && blocking.length === 0,
      score: blocking.length > 0 ? Math.min(78, scoreVal) : scoreVal,
      blocking_es: blocking,
      warnings_es: warnings,
      cost_usd: exactCost,
    };
  } catch (err: any) {
    console.warn('[render-worker] Vision QA contact-sheet audit skipped:', err?.message || err);
    return { evaluated: false, approved: true, score: null, blocking_es: [], warnings_es: [], cost_usd: 0 };
  }
}

export async function runPostRenderQaGate(params: {
  mp4Path: string;
  workDir: string;
  targetDurationS: number;
  outroDurationS?: number;
  introCoverS?: number;
  brandName: string;
  websiteDomain?: string;
  approvedHeadline?: string;
  exactCta: string;
  hasSignature: boolean;
  hasRealScreen: boolean;
  brandHasRealCaptures?: boolean;
  strictHispanicOnly?: boolean;
  narrationScenes?: Array<{ index?: number; narration?: string | null }>;
  allTextsForBrandCheck?: Array<string | null | undefined>;
  usedClipKeys?: string[];
  recentAccountClipKeys?: string[];
  avoidTerms: string[];
  visionAudit: WorkerVisionCostAudit;
  attempts: number;
  visionProxyUrl?: string | null;
  skipVisionSheetAudit?: boolean;
  phraseShots?: PhraseShot[];
  /** Single Source of Truth (v6.2): true when every scene clip was already approved & locked in Preview by the user/Vision. */
  allScenesPreviewLocked?: boolean;
}): Promise<PostRenderQaReport> {
  const qaOutDir = path.join(params.workDir, `qa_attempt_${params.attempts}`);
  const { stdout } = await execFileAsync(
    PYTHON_BIN,
    [
      '-B',
      VALIDATE_REEL_SCRIPT,
      params.mp4Path,
      qaOutDir,
      '--target-duration',
      String(params.targetDurationS || 15),
      '--outro-duration',
      String(params.outroDurationS ?? 1.75),
      '--intro-cover',
      String(params.introCoverS ?? 0.9),
    ],
    {
      env: { ...process.env, PYTHONDONTWRITEBYTECODE: '1' },
      maxBuffer: 8 * 1024 * 1024,
      timeout: 120_000,
    },
  );
  const tech = JSON.parse(String(stdout || '{}').trim());
  const checks: Array<{ id: string; label: string; ok: boolean; detail: string }> = Array.isArray(tech.checks)
    ? [...tech.checks]
    : [];
  const blocking: string[] = Array.isArray(tech.blocking_reasons_es) ? [...tech.blocking_reasons_es] : [];
  const warnings: string[] = Array.isArray(tech.warnings_es) ? [...tech.warnings_es] : [];
  let deterministicPenalty = 0;

  // Deterministic Strict Check 1: Exact Brand Kit name spelling (NEVER wrong casing or unauthorized "AI" suffix)
  const textsToCheck = [
    params.approvedHeadline,
    params.exactCta,
    ...(Array.isArray(params.allTextsForBrandCheck) ? params.allTextsForBrandCheck : []),
    ...(Array.isArray(params.narrationScenes) ? params.narrationScenes.map((s) => s?.narration) : []),
  ];
  const brandDrift = detectBrandNameDriftWorker(textsToCheck, params.brandName);
  checks.push({
    id: 'exact_brand_name',
    label: 'Nombre exacto de marca en voz y textos',
    ok: brandDrift.ok,
    detail: brandDrift.ok ? params.brandName : `Variante no autorizada: ${brandDrift.driftedMatches.join(', ')}`,
  });
  if (!brandDrift.ok) {
    deterministicPenalty += 18;
    blocking.push(
      `Nombre de marca mal escrito: aparece "${brandDrift.driftedMatches.join(', ')}" en lugar del nombre exacto "${params.brandName}".`,
    );
  }

  // Deterministic Strict Check 2: Complete sentences across scenes (NEVER split a phrase mid-sentence)
  if (Array.isArray(params.narrationScenes) && params.narrationScenes.length >= 2) {
    const splitRes = detectMidSentenceSceneSplitsWorker(params.narrationScenes);
    checks.push({
      id: 'complete_sentences',
      label: 'Frases completas sin cortes a mitad entre escenas',
      ok: splitRes.ok,
      detail: splitRes.ok ? 'Oraciones completas' : splitRes.badSplits[0]?.detail || 'Frase cortada',
    });
    if (!splitRes.ok) {
      deterministicPenalty += 18;
      blocking.push(
        `Frase de voz cortada a mitad entre escenas: ${splitRes.badSplits.map((b) => b.detail).slice(0, 2).join('; ')}.`,
      );
    }
  }

  // Deterministic Strict Check 3: Zero duplicate clips within reel AND zero stock clips reused from account history
  // (Tenant-owned Brand Kit captures & user uploads are MEANT to be reused across Reels; never block them as reused stock!)
  const isTenantOwnedOrBrandAssetKey = (ck: string): boolean =>
    /brand_capture:|brand_media:|\/creative-agent\/brand|\/creative-agent\/uploads|\/brand-kits\/|\/images\/marketing\//i.test(ck);
  const usedList = (params.usedClipKeys || []).map((k) => String(k || '').trim()).filter(Boolean);
  const recentSet = new Set((params.recentAccountClipKeys || []).map((k) => String(k || '').trim()).filter(Boolean));
  const seenInReel = new Set<string>();
  const dupInReel: string[] = [];
  const reusedFromAccount: string[] = [];
  for (const ck of usedList) {
    if (seenInReel.has(ck)) dupInReel.push(ck);
    seenInReel.add(ck);
    if (!isTenantOwnedOrBrandAssetKey(ck) && !params.allScenesPreviewLocked && recentSet.has(ck)) {
      reusedFromAccount.push(ck);
    }
  }
  const clipsUniqueOk = dupInReel.length === 0 && reusedFromAccount.length === 0;
  checks.push({
    id: 'no_duplicate_or_reused_clips',
    label: 'Clips únicos (sin repetir en el reel ni en la cuenta)',
    ok: clipsUniqueOk,
    detail: clipsUniqueOk
      ? `${seenInReel.size} clips únicos`
      : [
          dupInReel.length > 0 ? `repetido en reel: ${dupInReel.slice(0, 2).join(', ')}` : '',
          reusedFromAccount.length > 0 ? `reutilizado de la cuenta: ${reusedFromAccount.slice(0, 2).join(', ')}` : '',
        ]
          .filter(Boolean)
          .join(' · '),
  });
  if (!clipsUniqueOk) {
    deterministicPenalty += 18;
    if (dupInReel.length > 0) {
      blocking.push(`Clip repetido dentro del mismo reel (${dupInReel.slice(0, 2).join(', ')}).`);
    }
    if (reusedFromAccount.length > 0) {
      blocking.push(`Clip repetido del historial reciente de la cuenta (${reusedFromAccount.slice(0, 2).join(', ')}).`);
    }
  }

  // Deterministic Strict Check 4: Real product capture required when Brand Kit has real captures
  if (params.brandHasRealCaptures) {
    checks.push({
      id: 'real_product_capture_shown',
      label: 'Captura real del producto integrada con zoom',
      ok: params.hasRealScreen,
      detail: params.hasRealScreen ? 'Captura real activa' : 'Faltó incluir captura real del Brand Kit',
    });
    if (!params.hasRealScreen) {
      deterministicPenalty += 18;
      blocking.push('El Brand Kit tiene capturas reales del producto, pero el reel no mostró ninguna escena con captura real y zoom.');
    }
  }

  let visionRes: {
    evaluated: boolean;
    approved: boolean;
    score: number | null;
    blocking_es: string[];
    warnings_es: string[];
    cost_usd: number;
  } = { evaluated: false, approved: true, score: null, blocking_es: [], warnings_es: [], cost_usd: 0 };

  if (!params.skipVisionSheetAudit && tech.contact_sheet_path) {
    visionRes = await auditContactSheetWithVision({
      sheetPath: tech.contact_sheet_path,
      brandName: params.brandName,
      websiteDomain: params.websiteDomain,
      approvedHeadline: params.approvedHeadline,
      exactCta: params.exactCta,
      hasSignature: params.hasSignature,
      hasRealScreen: params.hasRealScreen,
      brandHasRealCaptures: Boolean(params.brandHasRealCaptures),
      strictHispanicOnly: Boolean(params.strictHispanicOnly),
      allScenesPreviewLocked: Boolean(params.allScenesPreviewLocked),
      avoidTerms: params.avoidTerms,
      visionProxyUrl: params.visionProxyUrl || null,
    });
  }

  if (visionRes.evaluated) {
    params.visionAudit.qa_sheet_calls = (params.visionAudit.qa_sheet_calls || 0) + 1;
    params.visionAudit.qa_sheet_cost_usd = Number(
      ((params.visionAudit.qa_sheet_cost_usd || 0) + visionRes.cost_usd).toFixed(5),
    );
    params.visionAudit.estimated_cost_usd = Number(
      ((params.visionAudit.estimated_cost_usd || 0) + visionRes.cost_usd).toFixed(5),
    );
    checks.push({
      id: 'vision_contact_sheet',
      label: 'Inspección visual estricta de 8 fotogramas reales',
      ok: visionRes.approved,
      detail: visionRes.approved
        ? `Aprobada (${visionRes.score ?? 92}/100)`
        : visionRes.blocking_es[0] || 'Detectó un defecto visual bloqueante',
    });
    if (!visionRes.approved && visionRes.blocking_es.length === 0) {
      blocking.push('La inspección visual de los 8 cuadros detectó defectos visibles incompatibles con el estándar.');
    }
    blocking.push(...visionRes.blocking_es);
    warnings.push(...visionRes.warnings_es);
  }

  // Strict Check 5 (v4): what the voice says MUST be what the viewer sees, phrase by phrase.
  let phraseTable: PhraseMatchRow[] | undefined;
  if (!params.skipVisionSheetAudit && Array.isArray(params.phraseShots) && params.phraseShots.length > 0) {
    const pf = await auditPhraseFramesWithVision({
      mp4Path: params.mp4Path,
      outDir: path.join(qaOutDir, 'phrase_frames'),
      shots: params.phraseShots,
      brandName: params.brandName,
      visionProxyUrl: params.visionProxyUrl || null,
    });
    phraseTable = pf.rows;
    if (pf.evaluated) {
      params.visionAudit.qa_sheet_calls = (params.visionAudit.qa_sheet_calls || 0) + 1;
      params.visionAudit.qa_sheet_cost_usd = Number(((params.visionAudit.qa_sheet_cost_usd || 0) + pf.cost_usd).toFixed(5));
      params.visionAudit.estimated_cost_usd = Number(((params.visionAudit.estimated_cost_usd || 0) + pf.cost_usd).toFixed(5));
      const bad = pf.rows.filter((r) => r.matches === false);
      const previewApprovedBypass = Boolean(params.allScenesPreviewLocked);
      checks.push({
        id: 'voice_image_match',
        label: 'Lo que dice la voz es lo que se ve (frase por frase)',
        ok: bad.length === 0 || previewApprovedBypass,
        detail:
          bad.length === 0
            ? `${pf.rows.length}/${pf.rows.length} frases coinciden`
            : previewApprovedBypass
              ? `Tomas aprobadas en Vista Previa (${bad.length} observación(es) creativa(s) no bloqueante(s))`
              : `${bad.length} de ${pf.rows.length} frases no coinciden`,
      });
      if (bad.length > 0) {
        if (previewApprovedBypass) {
          for (const r of bad.slice(0, 3)) {
            warnings.push(`Observación creativa en frase ${r.n} (aprobada en Vista Previa): se ve ${r.seen_es || 'toma aprobada'}.`);
          }
        } else {
          deterministicPenalty += 12 * bad.length;
          for (const r of bad.slice(0, 3)) {
            blocking.push(`La imagen no coincide con la voz en la frase ${r.n} («${r.phrase.slice(0, 70)}»): se ve ${r.seen_es || 'otra cosa'}.`);
          }
        }
      }
    } else {
      warnings.push('No se pudo verificar con Visión la correspondencia voz-imagen frase por frase.');
    }
  }

  const techScore = typeof tech.score === 'number' ? tech.score : 0;
  const blended =
    visionRes.evaluated && typeof visionRes.score === 'number'
      ? Math.round(techScore * 0.5 + visionRes.score * 0.5)
      : Math.round(techScore);
  const penalized = Math.max(0, Math.min(100, blended - deterministicPenalty));
  // Strict QA rule: ANY blocking failure MUST drop the score strictly below 90 (<= 82) and BLOCK delivery!
  const finalScore = blocking.length > 0 ? Math.min(82, penalized) : penalized;
  const passed = blocking.length === 0 && finalScore >= 90;
  const spanishSummary = passed
    ? `Control de calidad estricto aprobado (${finalScore}/100): marca exacta, formato 9:16 Full HD, audio ${tech?.metrics?.lufs ?? '-14'} LUFS y 8 cuadros verificados.`
    : blocking[0] || `El video obtuvo ${finalScore}/100 (< 90) y fue bloqueado por el control de calidad.`;

  const clipCostUsd = Number(
    Math.max(0, (params.visionAudit.estimated_cost_usd || 0) - (params.visionAudit.qa_sheet_cost_usd || 0)).toFixed(5),
  );
  const qaSheetCostUsd = Number((params.visionAudit.qa_sheet_cost_usd || 0).toFixed(5));

  return {
    passed,
    score: finalScore,
    spanish_summary: spanishSummary,
    blocking_reasons_es: Array.from(new Set(blocking)),
    warnings_es: Array.from(new Set(warnings)),
    checks,
    metrics: tech.metrics || {},
    frame_paths: Array.isArray(tech.frame_paths) ? tech.frame_paths : [],
    contact_sheet_path: tech.contact_sheet_path || null,
    phrase_match_table: phraseTable,
    vision_qa: {
      evaluated: visionRes.evaluated,
      approved: visionRes.approved,
      score: visionRes.score,
      reasons_es: [...visionRes.blocking_es, ...visionRes.warnings_es],
      cost_usd: visionRes.cost_usd,
    },
    cost_summary: {
      total_vision_cost_usd: Number((params.visionAudit.estimated_cost_usd || 0).toFixed(5)),
      clip_checks_cost_usd: clipCostUsd,
      qa_sheet_cost_usd: qaSheetCostUsd,
      cache_hits: params.visionAudit.cache_hits || 0,
      api_calls: (params.visionAudit.api_calls || 0) + (params.visionAudit.qa_sheet_calls || 0),
    },
    attempts: params.attempts,
  };
}

export function selectRetryScenesForQaFailure(params: {
  scenes: any[];
  qaReport: Pick<PostRenderQaReport, 'vision_qa' | 'phrase_match_table' | 'blocking_reasons_es'>;
  phraseShots?: PhraseShot[];
}): any[] {
  const list = Array.isArray(params.scenes) ? params.scenes : [];
  if (list.length === 0) return list;

  const shotByN = new Map<number, PhraseShot>((params.phraseShots || []).map((s) => [s.n, s]));
  const failedSceneNums = new Set<number>();
  for (const row of params.qaReport.phrase_match_table || []) {
    if (row.matches === false) {
      const sh = shotByN.get(row.n);
      const sceneNum1Based = sh ? Number(sh.scene_index) + 1 : Number(row.n);
      if (sceneNum1Based >= 1) failedSceneNums.add(sceneNum1Based);
    }
  }

  const contactSheetPassed = params.qaReport.vision_qa?.approved !== false;
  // Surgical retry: when contact-sheet QA passed and only specific phrase(s) failed voice-image match,
  // ONLY clear planned_media on those failing scenes so already-verified passing shots stay intact!
  if (contactSheetPassed && failedSceneNums.size > 0) {
    return list.map((sc: any, idx: number) => {
      const sNum = Number(sc?.index) || idx + 1;
      if (sc?.planned_media?.source === 'user_assigned_media' || sc?.media_requirement === 'real_screen_capture') {
        return sc;
      }
      return failedSceneNums.has(sNum) ? { ...sc, planned_media: undefined } : sc;
    });
  }

  const allPreviewLocked = list.every(
    (sc: any) =>
      Boolean(sc?.planned_media?.locked_by_preview && sc?.planned_media?.url) ||
      sc?.planned_media?.source === 'user_assigned_media' ||
      sc?.media_requirement === 'real_screen_capture',
  );
  // GOLDEN VISTA PREVIA -> MP4 CONTRACT: NEVER silently wipe all user-approved Preview scenes and substitute
  // random Mixkit/fallback clips behind the user's back when every scene was locked in Vista Previa!
  if (allPreviewLocked && failedSceneNums.size === 0) {
    return list;
  }

  return list.map((sc: any, idx: number) => {
    const sNum = Number(sc?.index) || idx + 1;
    if (sc?.planned_media?.source === 'user_assigned_media' || sc?.media_requirement === 'real_screen_capture') {
      return sc;
    }
    if (failedSceneNums.size > 0 && !failedSceneNums.has(sNum) && sc?.planned_media?.locked_by_preview) {
      return sc;
    }
    return { ...sc, planned_media: undefined };
  });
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
  const companyId = String(body.company_id || '').trim();
  const brandKit = body.brand_kit || {};
  const brandKitId = String(body.brand_kit_id || brandKit.id || '').trim().replace(/[^a-zA-Z0-9_-]/g, '');
  const safeBrandName = String(brandKit.name || '').trim();
  if (safeBrandName.length < 2 || safeBrandName.toLowerCase() === 'general') {
    throw new Error('MISSING_BRAND_NAME: Falta el nombre real de la empresa o marca en el Brand Kit.');
  }
  const brief = body.brief || {};
  assertWorkerBrandKitIsolation({
    companyId,
    brandKitId,
    urls: [
      brandKit.logo_url,
      brandKit.logo_white_url,
      brandKit.signature_url,
      body.custom_photo_url,
      brief?.workflow_demo?.real_screen_url,
    ],
  });
  const workDir = fs.mkdtempSync(path.join(os.tmpdir(), `creative-cover-${brandKitId || 'kit'}-${jobId}-`));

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

  const rawCoverScreenUrl = String(brief?.workflow_demo?.real_screen_url || '').trim() || null;
  const [logoDataUrl, logoWhiteDataUrl, coverSignatureDataUrl, customPhotoDataUrl, extractedFrame, coverRealScreenDataUrl] = await Promise.all([
    fetchImageAsDataUrl(brandKit.logo_url),
    fetchImageAsDataUrl(brandKit.logo_white_url),
    brandKit.signature_url ? fetchImageAsDataUrl(brandKit.signature_url) : Promise.resolve(null),
    safeCustomPhoto ? fetchImageAsDataUrl(safeCustomPhoto) : Promise.resolve(null),
    !safeCustomPhoto && body.existing_mp4_url
      ? extractRealFrameFromMp4Url({
          mp4Url: String(body.existing_mp4_url),
          workDir,
          requestedSecond: body.frame_second,
        })
      : Promise.resolve({ dataUrl: null, usedSecond: 0 }),
    rawCoverScreenUrl ? fetchImageAsDataUrl(rawCoverScreenUrl) : Promise.resolve(null),
  ]);
  const effectiveCoverLogo = logoDataUrl || logoWhiteDataUrl || null;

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
  const headline = String(brief.headline || body.topic || brandKit.name || 'Control total').slice(0, 72);

  const rawCoverDemo = brief?.workflow_demo && typeof brief.workflow_demo === 'object' ? brief.workflow_demo : null;
  const coverWorkflowDemo: ReelWorkflowDemoProps | undefined = rawCoverDemo
    ? {
        opening_context_label: String(rawCoverDemo.opening_context_label || 'SITUACIÓN REAL').slice(0, 36),
        opening_message: String(rawCoverDemo.opening_message || headline).slice(0, 68),
        demo_badge: String(rawCoverDemo.demo_badge || `ASÍ LO RESUELVE ${safeBrandName.toUpperCase()}`).slice(0, 42),
        demo_title: String(rawCoverDemo.demo_title || 'Cómo funciona paso a paso').slice(0, 52),
        steps: Array.isArray(rawCoverDemo.steps)
          ? rawCoverDemo.steps.slice(0, 3).map((st: any, idx: number) => ({
              label: String(st?.label || `Paso ${idx + 1}`).slice(0, 42),
              detail: String(st?.detail || '').slice(0, 62),
              status_badge: String(st?.status_badge || 'Listo').slice(0, 22),
            }))
          : [],
        approved_stat:
          rawCoverDemo.approved_stat && rawCoverDemo.approved_stat.label && rawCoverDemo.approved_stat.value
            ? {
                label: String(rawCoverDemo.approved_stat.label).slice(0, 34),
                value: String(rawCoverDemo.approved_stat.value).slice(0, 18),
              }
            : null,
        real_screen_data_url: coverRealScreenDataUrl,
      }
    : undefined;

  const inputProps: ReelCompositionProps = {
    brand: {
      id: brandKitId || null,
      name: safeBrandName,
      primary_color: /^#[0-9a-f]{6}$/i.test(String(brandKit.primary_color || '')) ? brandKit.primary_color : '#0176D3',
      secondary_color: /^#[0-9a-f]{6}$/i.test(String(brandKit.secondary_color || '')) ? brandKit.secondary_color : '#032D60',
      accent_color: /^#[0-9a-f]{6}$/i.test(String(brandKit.accent_color || '')) ? brandKit.accent_color : '#EEF5FC',
      gradient_end_color: /^#[0-9a-f]{6}$/i.test(String(brandKit.gradient_end_color || '')) ? brandKit.gradient_end_color : '',
      website_domain: String(brandKit.website_domain || '').trim().slice(0, 80),
      industry: String(brandKit.industry || '').trim().slice(0, 40),
      font_family: String(brandKit.font_family || 'Plus Jakarta Sans').slice(0, 60),
      language: String(brandKit.language || 'es').slice(0, 8),
      country: String(brandKit.country || '').slice(0, 64),
      logo_data_url: effectiveCoverLogo,
      logo_white_data_url: logoWhiteDataUrl,
      signature_data_url: coverSignatureDataUrl,
      tagline: brandKit.tagline || '',
      default_cta: String(brandKit.default_cta || 'Solicite una demo'),
    },
    kicker: String(brief.kicker || safeBrandName).slice(0, 30),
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
    workflowDemo: coverWorkflowDemo,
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

export const app = express();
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
    service: 'creative-render-worker',
    version: '4.9.0',
    full_hd_1080x1920: true,
    multi_tenant_clean_engine: true,
    brand_kit_isolation_guard: true,
    brand_pronunciation_rules: true,
    creative_finishes_v52: true,
    sequential_focus_highlight: true,
    single_copy_real_screen_stage: true,
    vision_grid_overlay: true,
    pixel_exact_ui_snapping: true,
    scene_plan_preview_lock: true,
    universal_action_coherence_v54: true,
    word_synced_motion_cues: true,
    commercial_sfx_library: true,
    duration_cap_140s: true,
    scene_media_audit: true,
    pixabay_strict_relevance_filter: true,
    pixabay_live_video_engine: Boolean(PIXABAY_API_KEY),
    pexels_live_video_engine: Boolean(PEXELS_API_KEY),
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
  const rawPitch = String(req.body?.pitch || '+0Hz').trim();
  const pitch = /^[+-]?\d{1,2}Hz$/i.test(rawPitch) ? rawPitch : '+0Hz';
  if (!text) {
    res.status(400).json({ ok: false, error: 'Missing text' });
    return;
  }
  const tmpOut = path.join(os.tmpdir(), `creative-vprev-${Date.now()}-${Math.random().toString(36).slice(2, 7)}.mp3`);
  try {
    const pyScript = `import asyncio, sys, edge_tts\nasync def go():\n  c = edge_tts.Communicate(sys.argv[1], sys.argv[2], rate=sys.argv[3], pitch=sys.argv[4])\n  await c.save(sys.argv[5])\nasyncio.run(go())\n`;
    await execFileAsync(PYTHON_BIN, ['-c', pyScript, text, voice, rate, pitch, tmpOut], { timeout: 20_000 });
    const bytes = fs.readFileSync(tmpOut);
    res.setHeader('Content-Type', 'audio/mpeg');
    res.send(bytes);
  } catch (err: any) {
    res.status(500).json({ ok: false, error: String(err?.message || err).slice(0, 200) });
  } finally {
    try { fs.unlinkSync(tmpOut); } catch {}
  }
});

app.post('/grid-overlay', async (req, res) => {
  const providedSecret = String(req.headers['x-creative-worker-secret'] || '');
  if (!WORKER_SECRET || !timingSafeSecretEqual(providedSecret, WORKER_SECRET)) {
    res.status(401).json({ ok: false, error: 'Unauthorized worker secret' });
    return;
  }

  const imageUrl = String(req.body?.image_url || '').trim();
  if (!imageUrl || !/^https?:\/\//i.test(imageUrl)) {
    res.status(400).json({ ok: false, error: 'Missing valid image_url' });
    return;
  }

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'creative-grid-'));
  const inPath = path.join(tmpDir, 'in.img');
  const outPath = path.join(tmpDir, 'grid.jpg');
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 8000);
    const imgResp = await fetch(imageUrl, { signal: controller.signal });
    clearTimeout(timer);
    if (!imgResp.ok) {
      res.status(400).json({ ok: false, error: `Failed to fetch screenshot (${imgResp.status})` });
      return;
    }
    const rawBuf = Buffer.from(await imgResp.arrayBuffer());
    if (rawBuf.length < 100 || rawBuf.length > 16 * 1024 * 1024) {
      res.status(400).json({ ok: false, error: 'Unsupported image size' });
      return;
    }
    let width: number | null = null;
    let height: number | null = null;
    if (rawBuf.length >= 24 && rawBuf[0] === 0x89 && rawBuf[1] === 0x50 && rawBuf[2] === 0x4e && rawBuf[3] === 0x47) {
      width = rawBuf.readUInt32BE(16);
      height = rawBuf.readUInt32BE(20);
    } else if (rawBuf.length >= 4 && rawBuf[0] === 0xff && rawBuf[1] === 0xd8) {
      let off = 2;
      while (off + 9 < rawBuf.length) {
        if (rawBuf[off] !== 0xff) break;
        const marker = rawBuf[off + 1];
        const segLen = rawBuf.readUInt16BE(off + 2);
        if (marker >= 0xc0 && marker <= 0xc3) {
          height = rawBuf.readUInt16BE(off + 5);
          width = rawBuf.readUInt16BE(off + 7);
          break;
        }
        off += 2 + Math.max(2, segLen);
      }
    }
    fs.writeFileSync(inPath, rawBuf);

    const fontCandidates = [
      '/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf',
      '/usr/share/fonts/truetype/liberation/LiberationSans-Bold.ttf',
      'C\\:/Windows/Fonts/arialbd.ttf',
    ];
    const resolvedFont = fontCandidates.find((p) => !p.includes('\\:') ? fs.existsSync(p) : fs.existsSync(p.replace('\\:', ':')));
    const fontArg = resolvedFont ? `fontfile='${resolvedFont}':` : '';

    // Exact-percentage drawbox ruler (ZERO integer-modulo drift on any aspect ratio!)
    const filters: string[] = ['scale=min(1280\\,iw):-2'];
    for (let p = 5; p <= 95; p += 10) {
      filters.push(`drawbox=x=round(iw*${p}/100):y=0:w=1:h=ih:color=blue@0.32:t=fill`);
      filters.push(`drawbox=x=0:y=round(ih*${p}/100):w=iw:h=1:color=blue@0.32:t=fill`);
    }
    for (let p = 10; p <= 90; p += 10) {
      filters.push(`drawbox=x=round(iw*${p}/100):y=0:w=2:h=ih:color=red@0.78:t=fill`);
      filters.push(`drawbox=x=0:y=round(ih*${p}/100):w=iw:h=2:color=red@0.78:t=fill`);
      filters.push(`drawtext=${fontArg}text='${p}':x=w*${p}/100-11:y=4:fontsize=16:fontcolor=yellow:box=1:boxcolor=black@0.82:boxborderw=3`);
      filters.push(`drawtext=${fontArg}text='${p}':x=w*${p}/100-11:y=h-22:fontsize=16:fontcolor=yellow:box=1:boxcolor=black@0.82:boxborderw=3`);
      filters.push(`drawtext=${fontArg}text='${p}':x=4:y=h*${p}/100-9:fontsize=16:fontcolor=yellow:box=1:boxcolor=black@0.82:boxborderw=3`);
      filters.push(`drawtext=${fontArg}text='${p}':x=w-28:y=h*${p}/100-9:fontsize=16:fontcolor=yellow:box=1:boxcolor=black@0.82:boxborderw=3`);
    }

    await execFileAsync(FFMPEG_BIN, ['-y', '-v', 'error', '-i', inPath, '-vf', filters.join(','), '-frames:v', '1', '-q:v', '3', outPath], {
      timeout: 15_000,
    });

    const outBytes = fs.readFileSync(outPath);
    res.json({
      ok: true,
      width,
      height,
      grid_data_url: `data:image/jpeg;base64,${outBytes.toString('base64')}`,
    });
  } catch (err: any) {
    res.status(500).json({ ok: false, error: String(err?.message || err).slice(0, 220) });
  } finally {
    try { fs.rmSync(tmpDir, { recursive: true, force: true }); } catch {}
  }
});

app.post('/snap-ui-zones', async (req, res) => {
  const providedSecret = String(req.headers['x-creative-worker-secret'] || '');
  if (!WORKER_SECRET || !timingSafeSecretEqual(providedSecret, WORKER_SECRET)) {
    res.status(401).json({ ok: false, error: 'Unauthorized worker secret' });
    return;
  }

  const imageUrl = String(req.body?.image_url || '').trim();
  const rawBoxes = Array.isArray(req.body?.boxes) ? req.body.boxes.slice(0, 8) : [];
  if (!imageUrl || !/^https?:\/\//i.test(imageUrl) || rawBoxes.length === 0) {
    res.status(400).json({ ok: false, error: 'Missing valid image_url or boxes' });
    return;
  }

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'creative-snap-'));
  const inPath = path.join(tmpDir, 'screen.img');
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 8000);
    const imgResp = await fetch(imageUrl, { signal: controller.signal });
    clearTimeout(timer);
    if (!imgResp.ok) {
      res.status(400).json({ ok: false, error: `Failed to fetch screenshot (${imgResp.status})` });
      return;
    }
    const rawBuf = Buffer.from(await imgResp.arrayBuffer());
    if (rawBuf.length < 100 || rawBuf.length > 16 * 1024 * 1024) {
      res.status(400).json({ ok: false, error: 'Unsupported image size' });
      return;
    }
    fs.writeFileSync(inPath, rawBuf);

    const { stdout } = await execFileAsync(
      PYTHON_BIN,
      [SNAP_ZONES_SCRIPT, inPath, JSON.stringify(rawBoxes)],
      { timeout: 12_000, maxBuffer: 2 * 1024 * 1024 },
    );
    const parsed = JSON.parse(String(stdout || '{}').trim());
    res.json({ ok: true, zones: Array.isArray(parsed?.zones) ? parsed.zones : rawBoxes });
  } catch (err: any) {
    res.status(500).json({ ok: false, error: String(err?.message || err).slice(0, 220) });
  } finally {
    try { fs.rmSync(tmpDir, { recursive: true, force: true }); } catch {}
  }
});

app.post('/capture-brand-url', async (req, res) => {
  const providedSecret = String(req.headers['x-creative-worker-secret'] || '');
  if (!WORKER_SECRET || !timingSafeSecretEqual(providedSecret, WORKER_SECRET)) {
    res.status(401).json({ ok: false, error: 'Unauthorized worker secret' });
    return;
  }

  const rawUrl = String(req.body?.url || '').trim();
  let parsedUrl: URL;
  try {
    parsedUrl = new URL(rawUrl);
  } catch {
    res.status(400).json({ ok: false, error: 'Invalid URL' });
    return;
  }
  const host = parsedUrl.hostname.toLowerCase().replace(/\.$/, '');
  const isPrivate =
    !host ||
    !host.includes('.') ||
    host === 'localhost' ||
    host.endsWith('.local') ||
    host.endsWith('.internal') ||
    host.startsWith('127.') ||
    host.startsWith('10.') ||
    host.startsWith('192.168.') ||
    host.startsWith('169.254.') ||
    host.startsWith('0.') ||
    /^172\.(1[6-9]|2\d|3[01])\./.test(host) ||
    host.includes(':');
  if ((parsedUrl.protocol !== 'https:' && parsedUrl.protocol !== 'http:') || isPrivate) {
    res.status(400).json({ ok: false, error: 'Unsafe or private URL blocked' });
    return;
  }

  const chromiumBin = process.env.REMOTION_BROWSER_EXECUTABLE || process.env.PUPPETEER_EXECUTABLE_PATH || '/usr/bin/chromium';
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'creative-brand-cap-'));
  try {
    const viewports: Array<{ kind: 'mobile' | 'desktop'; w: number; h: number; label: string; filename: string }> = [
      { kind: 'mobile', w: 390, h: 844, label: `Vista móvil ${host}`, filename: 'web_mobile_capture.png' },
      { kind: 'desktop', w: 1440, h: 900, label: `Vista escritorio ${host}`, filename: 'web_desktop_capture.png' },
    ];
    const captures: Array<{ kind: 'mobile' | 'desktop'; label: string; filename: string; data_url: string }> = [];
    for (const vp of viewports) {
      const outPath = path.join(tmpDir, vp.filename);
      try {
        await execFileAsync(
          chromiumBin,
          [
            '--headless=new',
            '--no-sandbox',
            '--disable-setuid-sandbox',
            '--disable-dev-shm-usage',
            '--disable-gpu',
            '--hide-scrollbars',
            `--window-size=${vp.w},${vp.h}`,
            '--virtual-time-budget=5500',
            `--screenshot=${outPath}`,
            parsedUrl.toString(),
          ],
          { timeout: 14_000, maxBuffer: 4 * 1024 * 1024 },
        );
        if (fs.existsSync(outPath)) {
          const buf = fs.readFileSync(outPath);
          if (buf.length > 5_000 && buf.length < 10 * 1024 * 1024) {
            captures.push({
              kind: vp.kind,
              label: vp.label,
              filename: vp.filename,
              data_url: `data:image/png;base64,${buf.toString('base64')}`,
            });
          }
        }
      } catch (capErr: any) {
        console.warn(`[render-worker] Brand URL ${vp.kind} capture skipped for ${host}:`, capErr?.message || capErr);
      }
    }
    res.json({ ok: true, captures });
  } catch (err: any) {
    res.status(500).json({ ok: false, error: String(err?.message || err).slice(0, 220) });
  } finally {
    try {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    } catch {}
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
    const resolvedCoverKitId = String(req.body?.brand_kit_id || req.body?.brand_kit?.id || '').trim() || null;
    const targets = req.body?.upload_targets || {};
    const coverUrl = await uploadAssetFile({
      companyId: company_id,
      brandKitId: resolvedCoverKitId,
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

  const dirsToClean: string[] = [];
  const startedAt = Date.now();
  try {
    console.log(`[render-worker] Starting 9:16 Reel job=${job_id} company=${company_id}`);
    const briefObj = req.body?.brief || {};
    const brandObj = req.body?.brand_kit || {};
    const targetDurationS = Number(req.body?.duration_seconds || briefObj?.duration_seconds || 15);
    const avoidTermsForQa: string[] = Array.from(
      new Set(
        [
          ...(Array.isArray(req.body?.avoid_terms) ? req.body.avoid_terms : []),
          ...(Array.isArray(briefObj?.avoid_terms) ? briefObj.avoid_terms : []),
          ...(Array.isArray(brandObj?.default_avoid_terms) ? brandObj.default_avoid_terms : []),
        ]
          .map((t: any) => String(t || '').trim())
          .filter(Boolean),
      ),
    );
    const hasRealScreenForQa = Boolean(
      briefObj?.workflow_demo?.real_screen_url ||
        (Array.isArray(req.body?.scene_media_overrides) &&
          req.body.scene_media_overrides.some((o: any) => /screen|captura|dashboard|ui/i.test(String(o?.label || '')))),
    );

    const strictHispanicForQa = Boolean(
      req.body?.strict_hispanic_only ??
        requiresStrictHispanicWorker(String(req.body?.extra_notes || briefObj?.creative_direction || ''), brandObj?.visual_keywords),
    );
    const brandHasRealCapturesForQa = Boolean(req.body?.brand_has_real_captures || briefObj?.brand_has_real_captures);
    const recentAccountKeysInitial: string[] = Array.isArray(req.body?.recent_brand_clip_keys)
      ? req.body.recent_brand_clip_keys.map(String).filter(Boolean)
      : [];
    const qaNarrationScenes = Array.isArray(briefObj?.reel_script?.scenes) ? briefObj.reel_script.scenes : [];
    const reqOverridesList: any[] = Array.isArray(req.body?.scene_media_overrides) ? req.body.scene_media_overrides : [];
    const hasOverrideForSceneNum = (sNum: number, totalScenes: number): boolean =>
      reqOverridesList.some((ov: any) => {
        if (!ov?.url) return false;
        const sl = ov.slot;
        if (typeof sl === 'number') return sl === sNum || (sl === 0 && sNum === 1);
        const parsedSl = Number(sl);
        if (Number.isFinite(parsedSl) && parsedSl >= 1) return parsedSl === sNum;
        if (sl === 'opening' && sNum === 1) return true;
        if (sl === 'closing' && sNum === totalScenes) return true;
        if (sl === 'development' && sNum > 1 && sNum < totalScenes) return true;
        return false;
      });
    const allScenesPreviewLockedForQa =
      qaNarrationScenes.length > 0 &&
      qaNarrationScenes.every((s: any, idx: number) => {
        const sNum = Number(s?.index) || idx + 1;
        return (
          Boolean(s?.planned_media?.locked_by_preview && s?.planned_media?.url) ||
          s?.planned_media?.source === 'user_assigned_media' ||
          hasOverrideForSceneNum(sNum, qaNarrationScenes.length)
        );
      });
    const qaAllTexts = [
      briefObj?.headline,
      briefObj?.subheadline,
      briefObj?.cta,
      ...(Array.isArray(briefObj?.reel_script?.hook_overlay) ? briefObj.reel_script.hook_overlay : []),
    ];

    let rendered = await renderReelJob(req.body);
    dirsToClean.push(rendered.workDir);

    let qaReport = await runPostRenderQaGate({
      mp4Path: rendered.mp4Path,
      workDir: rendered.workDir,
      targetDurationS,
      outroDurationS: 1.75,
      introCoverS: 0.9,
      brandName: String(brandObj?.name || 'Marca'),
      websiteDomain: String(brandObj?.website_domain || '').trim(),
      approvedHeadline: String(briefObj?.headline || req.body?.topic || '').slice(0, 140),
      exactCta: String(briefObj?.cta || brandObj?.default_cta || 'Solicite una demo'),
      hasSignature: Boolean(brandObj?.signature_url),
      hasRealScreen: hasRealScreenForQa,
      brandHasRealCaptures: brandHasRealCapturesForQa,
      strictHispanicOnly: strictHispanicForQa,
      narrationScenes: qaNarrationScenes,
      allTextsForBrandCheck: qaAllTexts,
      usedClipKeys: rendered.usedClipKeys,
      recentAccountClipKeys: recentAccountKeysInitial,
      avoidTerms: avoidTermsForQa,
      visionAudit: rendered.visionAudit,
      phraseShots: rendered.phraseShots,
      allScenesPreviewLocked: allScenesPreviewLockedForQa,
      visionProxyUrl: typeof callback_url === 'string' && callback_url.startsWith('https://') ? callback_url : null,
      attempts: 1,
    });

    // Real QA Gate: auto-retry ONCE with genuinely fresh alternative clips (surgical when only specific phrase(s) failed!)
    // GOLDEN CONTRACT: If EVERY scene was explicitly approved/locked in Vista Previa (including manual user overrides),
    // NEVER discard the user's chosen scenes and replace them with random Mixkit/fallback clips behind their back!
    const hasObjectiveNonPreviewFailure =
      !allScenesPreviewLockedForQa ||
      qaReport.blocking_reasons_es.some((r) => /negro|corrupt|resoluci|duraci|audio|lufs|pegad|marca|cta|duplicad/i.test(String(r || '')));
    if (!qaReport.passed && hasObjectiveNonPreviewFailure) {
      console.warn(
        `[render-worker] QA Gate attempt 1 failed for job=${job_id} (score=${qaReport.score}): ${qaReport.blocking_reasons_es.join(' | ')}. Retrying once with fresh clips...`,
      );
      const retryScenes = Array.isArray(briefObj?.reel_script?.scenes)
        ? selectRetryScenesForQaFailure({
            scenes: briefObj.reel_script.scenes,
            qaReport,
            phraseShots: rendered.phraseShots,
          })
        : briefObj?.reel_script?.scenes;
      const retryBody = {
        ...req.body,
        brief: {
          ...briefObj,
          ...(briefObj?.reel_script ? { reel_script: { ...briefObj.reel_script, scenes: retryScenes } } : {}),
        },
        recent_brand_clip_keys: Array.from(
          new Set([
            ...recentAccountKeysInitial,
            ...(rendered.usedClipKeys || []),
          ]),
        ),
        edge_vision_audit: rendered.visionAudit,
      };
      const retryRendered = await renderReelJob(retryBody);
      dirsToClean.push(retryRendered.workDir);
      rendered = retryRendered;
      qaReport = await runPostRenderQaGate({
        mp4Path: rendered.mp4Path,
        workDir: rendered.workDir,
        targetDurationS,
        outroDurationS: 1.75,
        introCoverS: 0.9,
        brandName: String(brandObj?.name || 'Marca'),
        websiteDomain: String(brandObj?.website_domain || '').trim(),
        approvedHeadline: String(briefObj?.headline || req.body?.topic || '').slice(0, 140),
        exactCta: String(briefObj?.cta || brandObj?.default_cta || 'Solicite una demo'),
        hasSignature: Boolean(brandObj?.signature_url),
        hasRealScreen: hasRealScreenForQa,
        brandHasRealCaptures: brandHasRealCapturesForQa,
        strictHispanicOnly: strictHispanicForQa,
        narrationScenes: qaNarrationScenes,
        allTextsForBrandCheck: qaAllTexts,
        usedClipKeys: rendered.usedClipKeys,
        recentAccountClipKeys: recentAccountKeysInitial,
        avoidTerms: avoidTermsForQa,
        visionAudit: rendered.visionAudit,
        phraseShots: rendered.phraseShots,
        allScenesPreviewLocked: allScenesPreviewLockedForQa,
        visionProxyUrl: typeof callback_url === 'string' && callback_url.startsWith('https://') ? callback_url : null,
        attempts: 2,
      });
    }

    const resolvedKitId = String(req.body?.brand_kit_id || req.body?.brand_kit?.id || '').trim() || null;
    const targets = req.body?.upload_targets || {};

    // Upload 4x2 QA contact sheet (via signed URL or service creds) so both passed and blocked renders expose visual evidence
    if (
      qaReport.contact_sheet_path &&
      (targets.qa_sheet_signed_url || (SUPABASE_URL && SUPABASE_SERVICE_ROLE_KEY))
    ) {
      try {
        qaReport.contact_sheet_url = await uploadAssetFile({
          companyId: company_id,
          brandKitId: resolvedKitId,
          jobId: job_id,
          fileName: 'reel_9_16_qa_sheet.jpg',
          filePath: qaReport.contact_sheet_path,
          contentType: 'image/jpeg',
          signedUploadUrl: targets.qa_sheet_signed_url,
          publicUrl: targets.qa_sheet_public_url,
        });
      } catch {
        // Non-blocking audit artifact
      }
    }

    // If STILL failing after automatic retry, NEVER deliver a broken reel — fail cleanly with plain Spanish explanation & refund!
    if (!qaReport.passed) {
      const plainSpanishError = (
        qaReport.blocking_reasons_es.join(' ') ||
        qaReport.spanish_summary ||
        'El video no superó el control de calidad automático. Revisa el guion o asigna tus propios clips antes de reintentar.'
      ).slice(0, 380);
      console.error(`[render-worker] QA Gate BLOCKED delivery for job=${job_id} after 2 attempts: ${plainSpanishError}`);
      await notifyCallback(String(callback_url || ''), {
        job_id,
        success: false,
        qa_score: qaReport.score,
        qa_report: qaReport,
        error_message: plainSpanishError,
        scene_media_audit: rendered.sceneMediaAudit,
        sfx_audit: rendered.sfxAudit,
        video_metadata: rendered.videoMetadata,
        vision_audit: rendered.visionAudit,
      });
      res.status(422).json({
        ok: false,
        qa_blocked: true,
        error: plainSpanishError,
        qa_score: qaReport.score,
        qa_report: qaReport,
        vision_audit: rendered.visionAudit,
      });
      return;
    }

    const [mp4Url, coverUrl] = await Promise.all([
      uploadAssetFile({
        companyId: company_id,
        brandKitId: resolvedKitId,
        jobId: job_id,
        fileName: 'reel_9_16_hd.mp4',
        filePath: rendered.mp4Path,
        contentType: 'video/mp4',
        signedUploadUrl: targets.mp4_signed_url,
        publicUrl: targets.mp4_public_url,
      }),
      uploadAssetFile({
        companyId: company_id,
        brandKitId: resolvedKitId,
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
      qa_score: qaReport.score,
      qa_report: qaReport,
      scene_media_audit: rendered.sceneMediaAudit,
      sfx_audit: rendered.sfxAudit,
      video_metadata: rendered.videoMetadata,
      vision_audit: rendered.visionAudit,
      used_clip_keys: rendered.usedClipKeys,
    });

    const elapsedS = Math.round((Date.now() - startedAt) / 1000);
    console.log(`[render-worker] Finished job=${job_id} QA=${qaReport.score}/100 (attempts=${qaReport.attempts}) in ${elapsedS}s -> ${mp4Url}`);
    res.json({
      ok: true,
      worker_job_id: job_id,
      mp4_url: mp4Url,
      cover_url: coverUrl,
      duration_s: rendered.durationS,
      qa_score: qaReport.score,
      qa_report: qaReport,
      video_metadata: rendered.videoMetadata,
      scene_media_audit: rendered.sceneMediaAudit,
      sfx_audit: rendered.sfxAudit,
      vision_audit: rendered.visionAudit,
      used_clip_keys: rendered.usedClipKeys,
      elapsed_s: elapsedS,
    });
  } catch (err: any) {
    const rawMsg = String(err?.message || err || '').trim();
    const friendlyMsg =
      rawMsg && !/^[A-Z0-9_]+$/.test(rawMsg)
        ? `No se pudo completar el video automáticamente: ${rawMsg}`.slice(0, 380)
        : 'No se pudo completar el render del video. Tus créditos fueron reembolsados automáticamente.';
    console.error(`[render-worker] Failed job=${job_id}:`, rawMsg);
    await notifyCallback(String(callback_url || ''), {
      job_id,
      success: false,
      error_message: friendlyMsg,
    });
    res.status(500).json({ ok: false, error: friendlyMsg });
  } finally {
    const cleanJobId = String(job_id || '').replace(/[^a-zA-Z0-9_-]/g, '');
    activeClipDirs.delete(cleanJobId);
    for (const d of dirsToClean) {
      try {
        fs.rmSync(d, { recursive: true, force: true });
      } catch {}
    }
  }
});

// Start HTTP server unless explicitly imported in dry-run test mode
if (process.env.WORKER_DRY_RUN !== '1') {
  app.listen(PORT, '0.0.0.0', () => {
    console.log(`[creative-render-worker] Listening on :${PORT} (bundle=${fs.existsSync(BUNDLE_DIR)})`);
  });
}
