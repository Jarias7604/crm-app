import type {
  CreativeBrandKit,
  CreativeBriefPayload,
  CreativeFinish,
  CreativeFormat,
  LogoPosition,
} from '../../services/creativeAgentService';

function hexToRgb(hex: string): [number, number, number] {
  const clean = (hex || '#0176D3').replace('#', '').trim();
  const full = clean.length === 3 ? clean.split('').map((c) => c + c).join('') : clean.padEnd(6, '0');
  const num = parseInt(full.slice(0, 6), 16);
  if (Number.isNaN(num)) return [1, 118, 211];
  return [(num >> 16) & 255, (num >> 8) & 255, num & 255];
}

/**
 * Studio Agency v4.2 — Claude Luminous Commercial Compositor (1080×1350 4:5 & 1080×1920 9:16).
 * 100% REAL HUMAN PHOTOGRAPHY (zero synthetic plastic AI faces) + 4 bright pearl-white agency architectures
 * modeled directly on Claude's approved Flyer.tsx (FLY01–FLY10) & Thumb.tsx (IC01–IC11 / ERP01–ERP10):
 *  1. bright_wave    — Editorial Luminoso + Tablet 3D (Claude heroRight: real photo right fade + 3 glass pills + 3D tablet + white CTA bar)
 *  2. glass_cards    — Foto Real + Tarjetas Cristal (Claude splitPills: bright top real photo + 3 floating cards + clean white bottom typography)
 *  3. editorial_pro  — Tablero Pro + Retrato Real (Claude tabletShowcase: pure pearl canvas + circular real portrait + large 3D dashboard + 3 pills)
 *  4. cinema_ribbon  — Portada Luminosa Editorial (Claude Thumb standard: real photo top + angled 3D mobile app card + pearl-white bold gradient lockup)
 */

export type CreativeVisualStyle = 'auto' | 'cinema_ribbon' | 'bright_wave' | 'glass_cards' | 'editorial_pro';
export type ConcreteVisualStyle = Exclude<CreativeVisualStyle, 'auto'>;

export const CREATIVE_VISUAL_STYLES: Array<{
  id: CreativeVisualStyle;
  label: string;
  desc: string;
}> = [
  { id: 'auto', label: 'Auto (Variado)', desc: 'Rota los 4 diseños luminosos con fotos reales para que cada pieza sea única' },
  { id: 'bright_wave', label: 'Editorial + Tablet', desc: 'Foto real luminosa + tarjetas de cristal + tablet 3D + barra CTA limpia' },
  { id: 'glass_cards', label: 'Foto + Tarjetas', desc: 'Foto real superior iluminada + 3 píldoras flotantes + titular grande sobre blanco' },
  { id: 'editorial_pro', label: 'Tablero Pro 3D', desc: 'Fondo perla luminoso + retrato real circular + tablero grande 3D + 3 beneficios' },
  { id: 'cinema_ribbon', label: 'Portada Estándar', desc: 'Foto real + vista móvil 3D inclinada + titular en degradado luminoso' },
];

export interface CuratedStockPhotoEntry {
  id: string;
  label: string;
  category: 'business' | 'church' | 'retail' | 'operations' | 'health' | 'food';
  src: string;
  subjectSide: 'left' | 'right' | 'center';
  keywords: string[];
}

// 100% REAL CAMERA PHOTOGRAPHY BANK (licensed Pexels / Mixkit video frames — ZERO AI plastic faces!)
export const CURATED_STOCK_BANK: readonly CuratedStockPhotoEntry[] = [
  {
    id: 'executive',
    label: 'Ejecutivo / Indicadores',
    category: 'business',
    src: '/creative-stock/executive.jpg',
    subjectSide: 'right',
    keywords: ['erp', 'crm', 'control', 'indicador', 'dashboard', 'gerente', 'empresa', 'negocio', 'sistema', 'metricas', 'graficas', 'siple', 'lotificadora', 'inmobiliaria', 'cierre', 'administracion'],
  },
  {
    id: 'pos_retail',
    label: 'Tienda / Punto de Venta',
    category: 'retail',
    src: '/creative-stock/pos_retail.jpg',
    subjectSide: 'right',
    keywords: ['pos', 'punto de venta', 'caja', 'tienda', 'mostrador', 'cobro', 'filas', 'venta', 'comercio', 'boutique', 'retail'],
  },
  {
    id: 'accounting',
    label: 'Oficina / DTE / Finanzas',
    category: 'business',
    src: '/creative-stock/accounting.jpg',
    subjectSide: 'left',
    keywords: ['dte', 'hacienda', 'factura', 'contab', 'contador', 'impuesto', 'iva', 'planilla', 'balance', 'fiscal', 'oficina'],
  },
  {
    id: 'warehouse',
    label: 'Bodega / Ferretería / Stock',
    category: 'operations',
    src: '/creative-stock/warehouse.jpg',
    subjectSide: 'right',
    keywords: ['bodega', 'inventario', 'ferreter', 'compra', 'stock', 'mercader', 'existencia', 'almacen', 'logistica', 'despacho'],
  },
  {
    id: 'pharmacy',
    label: 'Farmacia / Clínica / Salud',
    category: 'health',
    src: '/creative-stock/pharmacy.jpg',
    subjectSide: 'right',
    keywords: ['farmacia', 'clinica', 'medic', 'salud', 'lote', 'laboratorio', 'doctor', 'dental', 'paciente'],
  },
  {
    id: 'restaurant',
    label: 'Restaurante / Café',
    category: 'food',
    src: '/creative-stock/restaurant.jpg',
    subjectSide: 'right',
    keywords: ['restaurante', 'cafe', 'café', 'mesa', 'cocina', 'comida', 'barista', 'turno', 'panaderia', 'comanda'],
  },
  {
    id: 'multibranch',
    label: 'Equipo Latino / Empresas',
    category: 'business',
    src: '/creative-stock/multibranch.jpg',
    subjectSide: 'center',
    keywords: ['sucursal', 'multisucursal', 'tiendas', 'traslado', 'cadena', 'panel', 'equipo', 'socios', 'reunion', 'lean'],
  },
  {
    id: 'sales_team',
    label: 'Equipo Comercial / Ventas',
    category: 'business',
    src: '/creative-stock/sales_team.jpg',
    subjectSide: 'left',
    keywords: ['comision', 'vendedor', 'cobrar', 'cartera', 'credito', 'cliente', 'abono', 'leads', 'whatsapp', 'ventas', 'siple', 'cobranza', 'cuotas', 'lotificadora', 'terreno'],
  },
  {
    id: 'marketing_agency',
    label: 'Agencia / Estrategia Meta',
    category: 'business',
    src: '/creative-stock/marketing_agency.jpg',
    subjectSide: 'right',
    keywords: ['marketing', 'agencia', 'meta', 'anuncios', 'planning', 'campana', 'estrategia', 'reels', 'creativo', 'redes'],
  },
  {
    id: 'church_pastor',
    label: 'Iglesia · Pastor y Bienvenida',
    category: 'church',
    src: '/creative-stock/church_pastor.jpg',
    subjectSide: 'center',
    keywords: ['iglesia', 'iclesia', 'pastor', 'pastoral', 'ministerio', 'culto', 'visitantes', 'bienvenida', 'eclesiastica', 'congregacion', 'asistencia'],
  },
  {
    id: 'church_kids',
    label: 'Iglesia · Ministerio Infantil',
    category: 'church',
    src: '/creative-stock/church_kids.jpg',
    subjectSide: 'right',
    keywords: ['iglesia', 'iclesia', 'ninos', 'niños', 'infantil', 'escuela', 'maestra', 'registro', 'seguridad', 'ministerio', 'check-in'],
  },
  {
    id: 'church_families',
    label: 'Iglesia · Familias y Comunidad',
    category: 'church',
    src: '/creative-stock/church_families.jpg',
    subjectSide: 'center',
    keywords: ['iglesia', 'iclesia', 'familia', 'familias', 'comunidad', 'grupos', 'eventos', 'domingo', 'convivencia', 'congregacion'],
  },
  {
    id: 'church_worship',
    label: 'Iglesia · Alabanza y Culto',
    category: 'church',
    src: '/creative-stock/church_worship.jpg',
    subjectSide: 'center',
    keywords: ['iglesia', 'iclesia', 'alabanza', 'culto', 'adoracion', 'domingo', 'oracion', 'oración', 'congregacion', 'ministerio'],
  },
  {
    id: 'church_community',
    label: 'Iglesia · Alegría y Cuidado',
    category: 'church',
    src: '/creative-stock/church_community.jpg',
    subjectSide: 'center',
    keywords: ['iglesia', 'iclesia', 'comunidad', 'miembros', 'cuidado', 'seguimiento', 'oracion', 'oración', 'liderazgo', 'ofrendas'],
  },
  {
    id: 'church_sanctuary',
    label: 'Iglesia · Templo Luminoso',
    category: 'church',
    src: '/creative-stock/church_sanctuary.jpg',
    subjectSide: 'center',
    keywords: ['iglesia', 'iclesia', 'templo', 'santuario', 'parroquia', 'asistencia', 'domingo', 'administracion', 'eclesiastica'],
  },
  {
    id: 'church_children_park',
    label: 'Iglesia · Tranquilidad Familiar',
    category: 'church',
    src: '/creative-stock/church_children_park.jpg',
    subjectSide: 'center',
    keywords: ['iglesia', 'iclesia', 'tranquilidad', 'ninos', 'niños', 'padres', 'hijos', 'familias', 'cuidado', 'seguro'],
  },
];

function isChurchContext(text: string): boolean {
  const hay = String(text || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
  return /\b(iglesia|iclesia|church|pastor|pastores|pastoral|ministerio|eclesiastica|eclesiastico|culto|diezmo|ofrenda|ofrendas|parroquia|congregacion|oracion)\b/.test(
    hay,
  );
}

/**
 * Picks a 100% REAL photographic scene matching topic/industry.
 * Supports variationSeed so consecutive Flyers for the same brand (e.g., 4 Iclesia flyers)
 * automatically rotate across distinct REAL photographs instead of cloning the same image!
 */
export function pickCommercialStockPhoto(
  topic: string,
  objective = '',
  explicitUrl?: string | null,
  variationSeed = 0,
): string {
  if (explicitUrl && explicitUrl.trim()) return explicitUrl.trim();
  const rawHay = `${topic} ${objective}`.toLowerCase();
  const hay = rawHay.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  const seed = Math.abs(Math.floor(variationSeed || 0));

  // Dedicated real Church / Ministry pool (7 distinct sunlit real photographs!)
  if (isChurchContext(rawHay)) {
    const churchPool = CURATED_STOCK_BANK.filter((item) => item.category === 'church');
    const scored = churchPool
      .map((item, idx) => ({
        item,
        idx,
        score: item.keywords.reduce(
          (acc, kw) => acc + (kw !== 'iglesia' && kw !== 'iclesia' && hay.includes(kw.normalize('NFD').replace(/[\u0300-\u036f]/g, '')) ? 3 : 0),
          0,
        ),
      }))
      .sort((a, b) => b.score - a.score || a.idx - b.idx);

    // If a specific sub-topic matched strongly (e.g. niños/infantil), honor it on seed 0, otherwise rotate cleanly across real church scenes
    if (seed === 0 && scored[0] && scored[0].score > 0) {
      return scored[0].item.src;
    }
    const ordered = scored.map((s) => s.item.src);
    return ordered[seed % ordered.length] || '/creative-stock/church_pastor.jpg';
  }

  // Non-church commercial pool: strictly exclude church-only scenes so ERP/CRM NEVER gets church photos
  const bizPool = CURATED_STOCK_BANK.filter((item) => item.category !== 'church');
  const scored = bizPool.map((item, idx) => ({
    item,
    idx,
    score: item.keywords.reduce((acc, kw) => {
      const k = kw.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
      return acc + (hay.includes(k) ? (k.length >= 6 ? 2 : 1) : 0);
    }, 0),
  }));
  scored.sort((a, b) => b.score - a.score || a.idx - b.idx);

  if (scored[0] && scored[0].score > 0) {
    if (seed === 0) return scored[0].item.src;
    const topMatches = scored.filter((s) => s.score >= Math.max(1, scored[0].score - 1));
    if (topMatches.length > 1) {
      return topMatches[seed % topMatches.length].item.src;
    }
    if (seed > 0 && scored.length > 1) {
      const bizRotation = [scored[0].item.src, '/creative-stock/multibranch.jpg', '/creative-stock/sales_team.jpg', '/creative-stock/executive.jpg', '/creative-stock/marketing_agency.jpg'];
      const uniqueRot = Array.from(new Set(bizRotation));
      return uniqueRot[seed % uniqueRot.length];
    }
    return scored[0].item.src;
  }

  return bizPool[seed % bizPool.length]?.src || CURATED_STOCK_BANK[0].src;
}

export function resolveVisualStyle(
  requested: CreativeVisualStyle | undefined,
  stockUrl: string,
  variationSeed = 0,
): ConcreteVisualStyle {
  if (requested && requested !== 'auto') return requested;
  const stockMeta = CURATED_STOCK_BANK.find((s) => stockUrl.endsWith(s.src));
  const pool: ConcreteVisualStyle[] =
    stockMeta?.subjectSide === 'left'
      ? ['glass_cards', 'cinema_ribbon', 'editorial_pro', 'bright_wave']
      : stockMeta?.subjectSide === 'center'
        ? ['cinema_ribbon', 'glass_cards', 'bright_wave', 'editorial_pro']
        : ['bright_wave', 'cinema_ribbon', 'glass_cards', 'editorial_pro'];
  const idx = Math.abs(Math.floor(variationSeed)) % pool.length;
  return pool[idx];
}

function rgba(hex: string, alpha: number): string {
  const [r, g, b] = hexToRgb(hex);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

function lightenHex(hex: string, factor = 0.25): string {
  const [r, g, b] = hexToRgb(hex);
  const lr = Math.min(255, Math.round(r + (255 - r) * factor));
  const lg = Math.min(255, Math.round(g + (255 - g) * factor));
  const lb = Math.min(255, Math.round(b + (255 - b) * factor));
  return `#${lr.toString(16).padStart(2, '0')}${lg.toString(16).padStart(2, '0')}${lb.toString(16).padStart(2, '0')}`;
}

function normalizeDisplayBrandCopy(text: string): string {
  return String(text || '')
    .replace(/\biclesia\.ai\b/gi, 'iclesia.ai')
    .replace(/\biclesia\s+ai\b/gi, 'Iclesia')
    .replace(/(^|[^.])\biclesia\b(?!\.ai)/gi, (_m, p: string) => `${p}Iclesia`);
}

function isLotificationContext(text: string): boolean {
  const hay = String(text || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
  return /\b(siple|lotificadora|lotificacion|lotificaciones|lote|lotes|parcela|terreno|terrenos|inmobiliaria|cuotas de lote|mapa de lotes)\b/.test(
    hay,
  );
}

const LOT_MAP_SEMANTIC_COLORS = {
  available: { fill: '#DCFCE7', stroke: '#16A34A', text: '#166534', label: 'Disponible' },
  reserved: { fill: '#FEF3C7', stroke: '#D97706', text: '#92400E', label: 'Reservado' },
  sold: { fill: '#FEE2E2', stroke: '#DC2626', text: '#991B1B', label: 'Vendido' },
} as const;

function resolveBrandPalette(brandKit: CreativeBrandKit, creativeFinish: CreativeFinish = 'dinamico_comercial') {
  const rawName = normalizeDisplayBrandCopy(brandKit.name || 'Arias CRM');
  const cleanName = rawName.toLowerCase() === 'general' ? 'Arias CRM' : rawName;
  const lower = cleanName.toLowerCase();
  const primary = brandKit.primary_color || '#0176D3';
  const secondary = brandKit.secondary_color || '#071640';
  const accent = brandKit.accent_color || '';
  const customSurface = /^#[0-9a-f]{6}$/i.test(String(brandKit.surface_color || ''))
    ? String(brandKit.surface_color)
    : null;
  const finishCanvas =
    creativeFinish === 'sobrio'
      ? '#FAF9F6'
      : creativeFinish === 'limpio'
        ? '#F8FAFC'
        : customSurface && customSurface.toLowerCase() !== '#ffffff'
          ? customSurface
          : '#F7F8FC';

  if (lower.includes('iclesia') || accent.toLowerCase() === '#06c7d9' || primary.toLowerCase() === '#06c7d9') {
    return {
      cleanName: 'Iclesia',
      domainLabel: 'iclesia.ai',
      gradStops: ['#06C7D9', '#2563EB', '#6D4AFF'] as [string, string, string],
      primary: '#2563EB',
      secondary: '#071640',
      orbLeft: '#06C7D9',
      orbRight: '#6D4AFF',
      tintBg: '#EEF4FF',
      canvasBg: creativeFinish === 'sobrio' ? '#FAF9F6' : '#F7F8FC',
      darkInk: '#071640',
    };
  }
  if (lower.includes('lean') || accent.toLowerCase() === '#38bdf8') {
    return {
      cleanName,
      domainLabel: 'AI + LEAN™',
      gradStops: ['#0EA5E9', '#2563EB', '#1D4ED8'] as [string, string, string],
      primary: '#2563EB',
      secondary: '#0B1736',
      orbLeft: '#38BDF8',
      orbRight: '#2563EB',
      tintBg: '#EFF6FF',
      canvasBg: finishCanvas,
      darkInk: '#071640',
    };
  }
  const hasVividAccent =
    /^#[0-9a-f]{6}$/i.test(accent) &&
    accent.toLowerCase() !== '#eef5fc' &&
    accent.toLowerCase() !== '#fdf2f3' &&
    accent.toLowerCase() !== '#ffffff';
  const vivid = hasVividAccent ? accent : lightenHex(primary, 0.16);
  return {
    cleanName,
    domainLabel: cleanName,
    gradStops: [vivid, primary, secondary] as [string, string, string],
    primary,
    secondary,
    orbLeft: vivid,
    orbRight: primary,
    tintBg: rgba(primary, 0.11),
    canvasBg: finishCanvas,
    darkInk: '#0F172A',
  };
}

function makeBrandLinearGradient(
  ctx: CanvasRenderingContext2D,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  stops: [string, string, string],
): CanvasGradient {
  const g = ctx.createLinearGradient(x0, y0, x1, y1);
  g.addColorStop(0, stops[0]);
  g.addColorStop(0.52, stops[1]);
  g.addColorStop(1, stops[2]);
  return g;
}

function loadImgSafe(url?: string | null): Promise<HTMLImageElement | null> {
  if (!url) return Promise.resolve(null);
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    const timer = window.setTimeout(() => resolve(null), 8000);
    img.onload = () => {
      window.clearTimeout(timer);
      resolve(img);
    };
    img.onerror = () => {
      window.clearTimeout(timer);
      resolve(null);
    };
    img.src = url;
  });
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
) {
  const rad = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.arcTo(x + w, y, x + w, y + h, rad);
  ctx.arcTo(x + w, y + h, x, y + h, rad);
  ctx.arcTo(x, y + h, x, y, rad);
  ctx.arcTo(x, y, x + w, y, rad);
  ctx.closePath();
}

function wrapTextLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines: number,
): string[] {
  const words = String(text || '').trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return [];
  const lines: string[] = [];
  let current = '';

  for (let i = 0; i < words.length; i++) {
    const word = words[i];
    const test = current ? `${current} ${word}` : word;
    if (ctx.measureText(test).width <= maxWidth) {
      current = test;
    } else if (lines.length < maxLines - 1) {
      if (current) lines.push(current);
      current = word;
    } else {
      let trimmed = current || word;
      while (trimmed.length > 4 && ctx.measureText(`${trimmed}…`).width > maxWidth) {
        trimmed = trimmed.slice(0, -1).trimEnd();
      }
      lines.push(`${trimmed}…`);
      current = '';
      break;
    }
  }
  if (current && lines.length < maxLines) lines.push(current);
  return lines;
}

function drawCoverPhoto(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement,
  x: number,
  y: number,
  w: number,
  h: number,
  focusX = 0.5,
  focusY = 0.2,
) {
  ctx.save();
  ctx.beginPath();
  ctx.rect(x, y, w, h);
  ctx.clip();
  // Subtle natural sunlit daylight lift — crisp real photography, never muddy!
  ctx.filter = 'brightness(1.04) contrast(1.03) saturate(1.06)';
  const scale = Math.max(w / img.width, h / img.height);
  const dw = img.width * scale;
  const dh = img.height * scale;
  const dx = x - (dw - w) * focusX;
  const dy = y - (dh - h) * focusY;
  ctx.drawImage(img, dx, dy, dw, dh);
  ctx.filter = 'none';
  ctx.restore();
}

function drawLuminousOrbs(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  orbLeft: string,
  orbRight: string,
) {
  ctx.save();
  const g1 = ctx.createRadialGradient(width * 0.08, height * 0.82, 20, width * 0.08, height * 0.82, 420);
  g1.addColorStop(0, rgba(orbLeft, 0.16));
  g1.addColorStop(1, rgba(orbLeft, 0));
  ctx.fillStyle = g1;
  ctx.fillRect(0, height * 0.45, width * 0.6, height * 0.55);

  const g2 = ctx.createRadialGradient(width * 0.92, height * 0.9, 20, width * 0.92, height * 0.9, 440);
  g2.addColorStop(0, rgba(orbRight, 0.16));
  g2.addColorStop(1, rgba(orbRight, 0));
  ctx.fillStyle = g2;
  ctx.fillRect(width * 0.4, height * 0.45, width * 0.6, height * 0.55);
  ctx.restore();
}

type AgencyIconKind = 'store' | 'cart' | 'cube' | 'check_shield' | 'building' | 'document_dte' | 'chart_up' | 'heart' | 'users';

function drawAgencyIcon(
  ctx: CanvasRenderingContext2D,
  kind: AgencyIconKind,
  cx: number,
  cy: number,
  size: number,
  color: string,
  badgeText = 'PRO',
) {
  ctx.save();
  ctx.translate(cx, cy);
  const s = size / 48;
  ctx.scale(s, s);
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.lineWidth = 3.2;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  if (kind === 'heart') {
    ctx.beginPath();
    ctx.moveTo(0, 14);
    ctx.bezierCurveTo(-18, 2, -20, -14, -9, -15);
    ctx.bezierCurveTo(-3, -16, 0, -10, 0, -8);
    ctx.bezierCurveTo(0, -10, 3, -16, 9, -15);
    ctx.bezierCurveTo(20, -14, 18, 2, 0, 14);
    ctx.closePath();
    ctx.stroke();
  } else if (kind === 'users') {
    ctx.beginPath();
    ctx.arc(-5, -8, 6.5, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(10, -6, 5, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(-16, 15);
    ctx.quadraticCurveTo(-15, 2, -5, 2);
    ctx.quadraticCurveTo(5, 2, 6, 15);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(6, 4);
    ctx.quadraticCurveTo(16, 4, 18, 15);
    ctx.stroke();
  } else if (kind === 'store') {
    ctx.beginPath();
    ctx.moveTo(-20, -6);
    ctx.lineTo(-16, -18);
    ctx.lineTo(16, -18);
    ctx.lineTo(20, -6);
    ctx.closePath();
    ctx.stroke();
    for (const ax of [-13, -4, 5, 13]) {
      ctx.beginPath();
      ctx.arc(ax, -6, 4.5, 0, Math.PI);
      ctx.stroke();
    }
    ctx.strokeRect(-16, 0, 32, 18);
    ctx.strokeRect(-5, 6, 10, 12);
  } else if (kind === 'cart') {
    ctx.beginPath();
    ctx.moveTo(-18, -14);
    ctx.lineTo(-11, -14);
    ctx.lineTo(-6, 6);
    ctx.lineTo(14, 6);
    ctx.lineTo(18, -8);
    ctx.lineTo(-9, -8);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(-5, 14, 3.2, 0, Math.PI * 2);
    ctx.arc(12, 14, 3.2, 0, Math.PI * 2);
    ctx.fill();
  } else if (kind === 'cube') {
    ctx.beginPath();
    ctx.moveTo(0, -18);
    ctx.lineTo(16, -9);
    ctx.lineTo(16, 9);
    ctx.lineTo(0, 18);
    ctx.lineTo(-16, 9);
    ctx.lineTo(-16, -9);
    ctx.closePath();
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(-16, -9);
    ctx.lineTo(0, 0);
    ctx.lineTo(16, -9);
    ctx.moveTo(0, 0);
    ctx.lineTo(0, 18);
    ctx.stroke();
  } else if (kind === 'building') {
    ctx.strokeRect(-17, -14, 15, 32);
    ctx.strokeRect(2, -6, 15, 24);
    for (const wy of [-8, -1, 6]) {
      ctx.fillRect(-13, wy, 3, 3.5);
      ctx.fillRect(-8, wy, 3, 3.5);
    }
    for (const wy of [0, 7]) {
      ctx.fillRect(6, wy, 3, 3.5);
      ctx.fillRect(11, wy, 3, 3.5);
    }
  } else if (kind === 'document_dte') {
    drawRoundedRect(ctx, -15, -18, 26, 34, 4);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(-9, -9);
    ctx.lineTo(5, -9);
    ctx.moveTo(-9, -2);
    ctx.lineTo(5, -2);
    ctx.moveTo(-9, 5);
    ctx.lineTo(0, 5);
    ctx.stroke();
    drawRoundedRect(ctx, -4, 6, 22, 13, 6);
    ctx.fill();
    ctx.fillStyle = '#FFFFFF';
    ctx.font = '800 8px "Plus Jakarta Sans", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(badgeText.slice(0, 3).toUpperCase(), 7, 15);
  } else if (kind === 'chart_up') {
    const heights = [10, 16, 22, 29];
    heights.forEach((h, idx) => {
      drawRoundedRect(ctx, -18 + idx * 10, 18 - h, 7, h, 2);
      ctx.fill();
    });
    ctx.beginPath();
    ctx.moveTo(-16, 2);
    ctx.quadraticCurveTo(-2, -4, 15, -18);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(8, -18);
    ctx.lineTo(15, -18);
    ctx.lineTo(15, -11);
    ctx.stroke();
  } else {
    ctx.beginPath();
    ctx.moveTo(0, -18);
    ctx.lineTo(15, -11);
    ctx.lineTo(15, 2);
    ctx.quadraticCurveTo(15, 13, 0, 19);
    ctx.quadraticCurveTo(-15, 13, -15, 2);
    ctx.lineTo(-15, -11);
    ctx.closePath();
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(-7, 1);
    ctx.lineTo(-2, 6);
    ctx.lineTo(8, -5);
    ctx.stroke();
  }
  ctx.restore();
}

function drawBrandLockup(
  ctx: CanvasRenderingContext2D,
  brandKit: CreativeBrandKit,
  logoImg: HTMLImageElement | null,
  _logoWhiteImg: HTMLImageElement | null,
  x: number,
  y: number,
  mode: 'light_clean' | 'white_pill',
  custom?: { canvasW?: number; canvasH?: number; logoPosition?: LogoPosition; logoScale?: number },
) {
  const pal = resolveBrandPalette(brandKit);
  const scale = Math.max(0.75, Math.min(1.75, Number(custom?.logoScale ?? 1) || 1));
  const canvasW = custom?.canvasW || 1080;
  const canvasH = custom?.canvasH || 1350;
  const approxW = 280 * scale;
  const approxH = 74 * scale;
  let drawX = x;
  let drawY = y;
  if (custom?.logoPosition === 'top-center') {
    drawX = Math.round((canvasW - approxW) / 2);
  } else if (custom?.logoPosition === 'top-right') {
    drawX = Math.max(48, Math.round(canvasW - approxW - 56));
  } else if (custom?.logoPosition === 'bottom-left') {
    drawX = 56;
    drawY = Math.round(canvasH - approxH - 165);
  } else if (custom?.logoPosition === 'bottom-right') {
    drawX = Math.max(48, Math.round(canvasW - approxW - 56));
    drawY = Math.round(canvasH - approxH - 165);
  }

  ctx.save();
  ctx.translate(drawX, drawY);
  ctx.scale(scale, scale);

  if (mode === 'white_pill') {
    const pillW = 276;
    const pillH = 74;
    ctx.shadowColor = 'rgba(7, 22, 64, 0.22)';
    ctx.shadowBlur = 26;
    ctx.shadowOffsetY = 8;
    drawRoundedRect(ctx, 0, 0, pillW, pillH, 37);
    ctx.fillStyle = 'rgba(255,255,255,0.97)';
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.shadowOffsetY = 0;
    ctx.strokeStyle = rgba(pal.primary, 0.14);
    ctx.lineWidth = 1.6;
    ctx.stroke();

    if (logoImg) {
      const ratio = Math.min(212 / logoImg.width, 48 / logoImg.height);
      const dw = logoImg.width * ratio;
      const dh = logoImg.height * ratio;
      ctx.drawImage(logoImg, (pillW - dw) / 2, (pillH - dh) / 2, dw, dh);
    } else {
      // Clean wordmark fallback (ZERO single-letter initial circles!)
      ctx.font = '900 28px "Plus Jakarta Sans", "Segoe UI", system-ui, sans-serif';
      ctx.fillStyle = pal.darkInk;
      ctx.textAlign = 'center';
      ctx.fillText(pal.cleanName.slice(0, 18), pillW / 2, pillH / 2 + 8, pillW - 36);
      drawRoundedRect(ctx, pillW / 2 - 36, pillH - 12, 72, 4, 2);
      ctx.fillStyle = makeBrandLinearGradient(ctx, pillW / 2 - 36, pillH - 12, pillW / 2 + 36, pillH - 8, pal.gradStops);
      ctx.fill();
      ctx.textAlign = 'left';
    }
    ctx.restore();
    return;
  }

  // Light clean mode directly on pearl-white canvas (exact Claude FLY01/FLY04/FLY05 header!)
  if (logoImg) {
    const ratio = Math.min(270 / logoImg.width, 62 / logoImg.height);
    const dw = logoImg.width * ratio;
    const dh = logoImg.height * ratio;
    ctx.drawImage(logoImg, 0, 0, dw, dh);
    drawRoundedRect(ctx, 0, dh + 12, 88, 6, 3);
    ctx.fillStyle = makeBrandLinearGradient(ctx, 0, dh + 12, 88, dh + 18, pal.gradStops);
    ctx.fill();
  } else {
    const parts = pal.cleanName.trim().split(/\s+/);
    const first = parts[0] || 'Arias';
    const rest = parts.slice(1).join(' ');
    ctx.font = '900 44px "Plus Jakarta Sans", "Segoe UI", system-ui, sans-serif';
    ctx.fillStyle = pal.darkInk;
    ctx.fillText(first, 0, 42);
    if (rest) {
      const w1 = ctx.measureText(first).width;
      ctx.fillStyle = pal.primary;
      ctx.fillText(` ${rest}`, w1, 42);
    }
    drawRoundedRect(ctx, 0, 56, 94, 6, 3);
    ctx.fillStyle = makeBrandLinearGradient(ctx, 0, 56, 94, 62, pal.gradStops);
    ctx.fill();
  }
  ctx.restore();
}

function drawCurvedBrandRibbon(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  stops: [string, string, string],
) {
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(width * 0.66, 0);
  ctx.bezierCurveTo(width * 0.79, height * 0.055, width * 0.91, height * 0.125, width, height * 0.195);
  ctx.lineTo(width, 0);
  ctx.closePath();
  ctx.fillStyle = makeBrandLinearGradient(ctx, width * 0.66, 0, width, height * 0.2, stops);
  ctx.fill();

  ctx.beginPath();
  ctx.moveTo(width * 0.76, 0);
  ctx.bezierCurveTo(width * 0.86, height * 0.045, width * 0.94, height * 0.09, width, height * 0.14);
  ctx.lineTo(width, 0);
  ctx.closePath();
  ctx.fillStyle = 'rgba(255,255,255,0.20)';
  ctx.fill();
  ctx.restore();
}

function drawCleanFooterBar(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  ctaLabel: string,
  pal: ReturnType<typeof resolveBrandPalette>,
) {
  const barX = 52;
  const barW = width - 104;
  const barH = 104;
  const barY = height - barH - 42;

  ctx.save();
  ctx.shadowColor = 'rgba(7, 22, 64, 0.12)';
  ctx.shadowBlur = 32;
  ctx.shadowOffsetY = 12;
  drawRoundedRect(ctx, barX, barY, barW, barH, 28);
  ctx.fillStyle = '#FFFFFF';
  ctx.fill();
  ctx.shadowBlur = 0;
  ctx.shadowOffsetY = 0;
  ctx.strokeStyle = rgba(pal.primary, 0.16);
  ctx.lineWidth = 1.8;
  ctx.stroke();

  // Gradient pill CTA button on left — NEVER truncate user CTA at 26 chars! Auto-scales crisply up to 46 chars.
  const cleanCta = normalizeDisplayBrandCopy(ctaLabel || 'Solicite una demo').trim().slice(0, 46).toUpperCase();
  const ctaFontSize = cleanCta.length > 34 ? 19 : cleanCta.length > 26 ? 21 : 25;
  ctx.font = `800 ${ctaFontSize}px "Plus Jakarta Sans", "Segoe UI", system-ui, sans-serif`;
  const measuredW = ctx.measureText(cleanCta).width;
  const btnW = Math.min(620, Math.max(290, measuredW + 68));
  const btnH = 66;
  const btnX = barX + 22;
  const btnY = barY + (barH - btnH) / 2;

  ctx.shadowColor = rgba(pal.primary, 0.34);
  ctx.shadowBlur = 22;
  ctx.shadowOffsetY = 8;
  drawRoundedRect(ctx, btnX, btnY, btnW, btnH, 33);
  ctx.fillStyle = makeBrandLinearGradient(ctx, btnX, btnY, btnX + btnW, btnY + btnH, pal.gradStops);
  ctx.fill();
  ctx.shadowBlur = 0;
  ctx.shadowOffsetY = 0;

  ctx.fillStyle = '#FFFFFF';
  ctx.textAlign = 'center';
  ctx.fillText(cleanCta, btnX + btnW / 2, btnY + Math.round(btnH / 2 + ctaFontSize * 0.34), btnW - 28);

  // Clean brand/domain + subtle caption on right
  ctx.textAlign = 'right';
  ctx.font = '800 29px "Plus Jakarta Sans", "Segoe UI", system-ui, sans-serif';
  ctx.fillStyle = pal.darkInk;
  ctx.fillText(pal.domainLabel, barX + barW - 28, barY + 52, barW - btnW - 72);

  ctx.font = '600 16px "Plus Jakarta Sans", "Segoe UI", system-ui, sans-serif';
  ctx.fillStyle = '#64748B';
  ctx.fillText(`Imagen ilustrativa · ${pal.cleanName}`, barX + barW - 28, barY + 78, barW - btnW - 72);
  ctx.textAlign = 'left';
  ctx.restore();
}

function drawHeadlineWithBrandAccent(
  ctx: CanvasRenderingContext2D,
  lines: string[],
  x: number,
  startY: number,
  fontSize: number,
  lineGap: number,
  pal: ReturnType<typeof resolveBrandPalette>,
) {
  let y = startY;
  ctx.font = `800 ${fontSize}px "Plus Jakarta Sans", "Segoe UI", system-ui, sans-serif`;
  lines.forEach((line, idx) => {
    const words = line.split(' ');
    const isLast = idx === lines.length - 1;
    if (isLast && words.length >= 2) {
      const accentCount = words[words.length - 1].length <= 4 && words.length >= 3 ? 2 : 1;
      const headPart = `${words.slice(0, words.length - accentCount).join(' ')} `;
      const accentPart = words.slice(words.length - accentCount).join(' ');
      ctx.fillStyle = pal.darkInk;
      ctx.fillText(headPart, x, y);
      const w1 = ctx.measureText(headPart).width;
      const w2 = ctx.measureText(accentPart).width;
      ctx.fillStyle = makeBrandLinearGradient(ctx, x + w1, y - fontSize, x + w1 + w2, y, pal.gradStops);
      ctx.fillText(accentPart, x + w1, y);
    } else if (isLast && lines.length > 1) {
      const wLine = ctx.measureText(line).width;
      ctx.fillStyle = makeBrandLinearGradient(ctx, x, y - fontSize, x + wLine, y, pal.gradStops);
      ctx.fillText(line, x, y);
    } else {
      ctx.fillStyle = pal.darkInk;
      ctx.fillText(line, x, y);
    }
    y += fontSize + lineGap;
  });
  return y;
}

/**
 * Vector-sharp 3D Software Tablet Mockup tinted dynamically to the Brand Kit's palette.
 * Adapts automatically to Church/Iclesia, Clinic/Health, ERP/POS/Commerce, or CRM/Marketing.
 * Zero real client/supplier PII — purely illustrative SaaS UI.
 */
function drawSoftwareTabletMockup(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  brandKit: CreativeBrandKit,
  angleDeg = -2.2,
  contextHints?: { topic?: string; bullets?: string[] },
) {
  const pal = resolveBrandPalette(brandKit);
  const hay = `${brandKit.name || ''} ${brandKit.tagline || ''} ${contextHints?.topic || ''} ${(contextHints?.bullets || []).join(' ')}`.toLowerCase();
  const isLotification = isLotificationContext(hay);
  const isChurch = !isLotification && isChurchContext(hay);
  const isHealth = !isLotification && /clinic|medic|doctor|dental|dentist|farmacia|salud|paciente/.test(hay);
  const isErpOrCommerce = !isLotification && /erp|pos|inventario|bodega|dte|hacienda|factura|caja|compras|ventas|contab|crm|negocio/.test(hay);

  const baseW = 540;
  const baseH = 360;
  const scaleX = w / baseW;
  const scaleY = h / baseH;

  ctx.save();
  ctx.translate(x + w / 2, y + h / 2);
  ctx.rotate((angleDeg * Math.PI) / 180);
  ctx.scale(scaleX, scaleY);
  ctx.translate(-baseW / 2, -baseH / 2);

  // Soft elevation shadow + crisp dark hardware bezel + white outer rim (exact Claude tablet!)
  ctx.shadowColor = 'rgba(7, 22, 64, 0.30)';
  ctx.shadowBlur = 42;
  ctx.shadowOffsetY = 18;
  drawRoundedRect(ctx, 0, 0, baseW, baseH, 26);
  ctx.fillStyle = '#151A28';
  ctx.fill();
  ctx.shadowBlur = 0;
  ctx.shadowOffsetY = 0;
  ctx.strokeStyle = 'rgba(255,255,255,0.75)';
  ctx.lineWidth = 2.5;
  ctx.stroke();

  const pad = 12;
  const sx = pad;
  const sy = pad;
  const sw = baseW - pad * 2;
  const sh = baseH - pad * 2;
  drawRoundedRect(ctx, sx, sy, sw, sh, 16);
  ctx.fillStyle = '#F8FAFC';
  ctx.fill();

  ctx.save();
  drawRoundedRect(ctx, sx, sy, sw, sh, 16);
  ctx.clip();

  const sideW = Math.round(sw * 0.25);
  ctx.fillStyle = isChurch ? '#0F1B3D' : '#1B2130';
  ctx.fillRect(sx, sy, sideW, sh);

  ctx.font = '800 14px "Plus Jakarta Sans", "Segoe UI", system-ui, sans-serif';
  ctx.fillStyle = '#FFFFFF';
  ctx.fillText(pal.cleanName.slice(0, 12).toUpperCase(), sx + 14, sy + 28);

  drawRoundedRect(ctx, sx + 10, sy + 42, sideW - 20, 26, 8);
  ctx.fillStyle = makeBrandLinearGradient(ctx, sx + 10, sy + 42, sx + sideW - 10, sy + 68, pal.gradStops);
  ctx.fill();
  ctx.font = '700 11.5px "Plus Jakarta Sans", "Segoe UI", system-ui, sans-serif';
  ctx.fillStyle = '#FFFFFF';
  ctx.fillText('Panel en vivo', sx + 18, sy + 59);

  const menuItems = isLotification
    ? ['Mapa de Lotes', 'Ventas', 'Administración', 'Cobranza', 'Cierre Mensual']
    : isChurch
    ? ['Radar Pastoral', 'Familias', 'Niños Check-in', 'Eventos', 'Ofrendas']
    : isHealth
      ? ['Citas hoy', 'Pacientes', 'Expedientes', 'Recetas', 'Seguimiento']
      : isErpOrCommerce
        ? ['Ventas / POS', 'Inventario', 'Facturación DTE', 'Cuentas x Cobrar', 'Reportes']
        : ['Panel Principal', 'Clientes', 'Campañas', 'Agenda', 'Resultados'];
  ctx.fillStyle = '#94A3B8';
  ctx.font = '600 11px "Plus Jakarta Sans", "Segoe UI", system-ui, sans-serif';
  menuItems.forEach((lbl, idx) => {
    ctx.fillText(lbl, sx + 16, sy + 92 + idx * 28);
  });

  const mx = sx + sideW + 16;
  const mw = sw - sideW - 32;
  ctx.font = '800 16px "Plus Jakarta Sans", "Segoe UI", system-ui, sans-serif';
  ctx.fillStyle = '#0F172A';
  ctx.fillText(
    isLotification
      ? 'Mapa de Lotes en Vivo'
      : isChurch
        ? 'Panel Pastoral en Vivo'
        : isHealth
          ? 'Agenda Clínica'
          : 'Resumen Ejecutivo',
    mx,
    sy + 30,
  );

  drawRoundedRect(ctx, mx + mw - 92, sy + 14, 92, 22, 11);
  ctx.fillStyle = '#DCFCE7';
  ctx.fill();
  ctx.font = '800 10px "Plus Jakarta Sans", "Segoe UI", system-ui, sans-serif';
  ctx.fillStyle = '#15803D';
  ctx.textAlign = 'center';
  ctx.fillText('En tiempo real', mx + mw - 46, sy + 29);
  ctx.textAlign = 'left';

  const kpiW = (mw - 12) / 2;
  const kpiH = 62;
  // Qualitative operational cards only — ZERO fabricated percentages or unapproved currency figures!
  const kpis = isLotification
    ? [
        { label: 'Ventas', value: 'Lotes al día', delta: 'En vivo', accent: '#16A34A' },
        { label: 'Administración', value: 'Cierre en orden', delta: 'Verificado', accent: pal.primary },
      ]
    : isChurch
    ? [
        { label: 'Turnos del domingo', value: 'Asignados', delta: 'Al día', accent: pal.primary },
        { label: 'Voluntarios', value: 'Confirmados', delta: 'En orden', accent: '#059669' },
      ]
    : isHealth
      ? [
          { label: 'Agenda clínica', value: 'Confirmada', delta: 'Al día', accent: pal.primary },
          { label: 'Seguimiento', value: 'En orden', delta: 'Activo', accent: '#059669' },
        ]
      : isErpOrCommerce
        ? [
            { label: 'Existencia real', value: 'Disponible', delta: 'En vivo', accent: pal.primary },
            { label: 'Factura DTE', value: 'Validada', delta: 'Emitida', accent: '#059669' },
          ]
        : [
            { label: 'Operación diaria', value: 'Centralizada', delta: 'En vivo', accent: pal.primary },
            { label: 'Seguimiento', value: 'Al día', delta: 'Activo', accent: '#059669' },
          ];
  kpis.forEach((k, idx) => {
    const kx = mx + idx * (kpiW + 12);
    const ky = sy + 48;
    drawRoundedRect(ctx, kx, ky, kpiW, kpiH, 11);
    ctx.fillStyle = '#FFFFFF';
    ctx.fill();
    ctx.strokeStyle = '#E2E8F0';
    ctx.lineWidth = 1.2;
    ctx.stroke();

    ctx.font = '600 10px "Plus Jakarta Sans", "Segoe UI", system-ui, sans-serif';
    ctx.fillStyle = '#64748B';
    ctx.fillText(k.label, kx + 12, ky + 20);

    ctx.font = '900 16px "Plus Jakarta Sans", "Segoe UI", system-ui, sans-serif';
    ctx.fillStyle = '#0F172A';
    ctx.fillText(k.value, kx + 12, ky + 45);

    ctx.font = '800 10.5px "Plus Jakarta Sans", "Segoe UI", system-ui, sans-serif';
    ctx.fillStyle = k.accent;
    ctx.textAlign = 'right';
    ctx.fillText(k.delta, kx + kpiW - 12, ky + 45);
    ctx.textAlign = 'left';
  });

  const chartY = sy + 124;
  const chartH = sh - 140;
  if (chartH > 54) {
    drawRoundedRect(ctx, mx, chartY, mw, chartH, 12);
    ctx.fillStyle = '#FFFFFF';
    ctx.fill();
    ctx.strokeStyle = '#E2E8F0';
    ctx.lineWidth = 1.2;
    ctx.stroke();

    if (isLotification) {
      // SIPLE Semantic Lot Map Grid: Disponible (#16A34A green), Reservado (#D97706 amber), Vendido (#DC2626 red)
      const lots: Array<{ code: string; status: 'available' | 'reserved' | 'sold' }> = [
        { code: 'A-01', status: 'available' },
        { code: 'A-02', status: 'reserved' },
        { code: 'A-03', status: 'sold' },
        { code: 'A-04', status: 'available' },
        { code: 'B-01', status: 'available' },
        { code: 'B-02', status: 'sold' },
        { code: 'B-03', status: 'reserved' },
        { code: 'B-04', status: 'available' },
      ];
      const legendItems: Array<{ status: 'available' | 'reserved' | 'sold' }> = [
        { status: 'available' },
        { status: 'reserved' },
        { status: 'sold' },
      ];
      let legX = mx + 12;
      legendItems.forEach((lg) => {
        const c = LOT_MAP_SEMANTIC_COLORS[lg.status];
        ctx.beginPath();
        ctx.arc(legX + 5, chartY + 18, 4.5, 0, Math.PI * 2);
        ctx.fillStyle = c.stroke;
        ctx.fill();
        ctx.font = '700 9.5px "Plus Jakarta Sans", "Segoe UI", system-ui, sans-serif';
        ctx.fillStyle = '#334155';
        ctx.fillText(c.label, legX + 13, chartY + 21);
        legX += ctx.measureText(c.label).width + 26;
      });

      const cols = 4;
      const rows = 2;
      const padX = 12;
      const gapX = 8;
      const gapY = 8;
      const gridTop = chartY + 32;
      const cellW = (mw - padX * 2 - gapX * (cols - 1)) / cols;
      const cellH = Math.max(24, (chartH - 44 - gapY * (rows - 1)) / rows);
      lots.forEach((lt, idx) => {
        const col = idx % cols;
        const row = Math.floor(idx / cols);
        const cx = mx + padX + col * (cellW + gapX);
        const cy = gridTop + row * (cellH + gapY);
        const c = LOT_MAP_SEMANTIC_COLORS[lt.status];
        drawRoundedRect(ctx, cx, cy, cellW, cellH, 8);
        ctx.fillStyle = c.fill;
        ctx.fill();
        ctx.strokeStyle = c.stroke;
        ctx.lineWidth = 1.6;
        ctx.stroke();

        ctx.font = '800 11px "Plus Jakarta Sans", "Segoe UI", system-ui, sans-serif';
        ctx.fillStyle = c.text;
        ctx.textAlign = 'center';
        ctx.fillText(lt.code, cx + cellW / 2, cy + cellH * 0.48);
        ctx.font = '700 8.5px "Plus Jakarta Sans", "Segoe UI", system-ui, sans-serif';
        ctx.fillText(c.label, cx + cellW / 2, cy + cellH * 0.78);
        ctx.textAlign = 'left';
      });
    } else {
      const bars = [0.40, 0.56, 0.50, 0.72, 0.66, 0.86, 0.96];
      const barGap = 10;
      const barAreaW = mw - 28;
      const barW = (barAreaW - barGap * (bars.length - 1)) / bars.length;
      const maxBarH = chartH - 34;
      bars.forEach((ratio, idx) => {
        const bh = Math.max(12, Math.round(maxBarH * ratio));
        const bx = mx + 14 + idx * (barW + barGap);
        const by = chartY + chartH - 14 - bh;
        drawRoundedRect(ctx, bx, by, barW, bh, 6);
        ctx.fillStyle =
          idx >= bars.length - 2
            ? makeBrandLinearGradient(ctx, bx, by, bx, by + bh, pal.gradStops)
            : rgba(pal.primary, 0.30);
        ctx.fill();
      });
    }
  }

  ctx.restore();
  ctx.restore();
}

/**
 * Crisp Tilted 3D Mobile App Mockup (exact Claude HOJA_PORTADAS_R01_R11 iPhone mockup!)
 * Used on Claude Luminous Cover (cinema_ribbon 4:5 & Reel 9:16 Cover).
 */
function drawMobileAppPhoneMockup(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  brandKit: CreativeBrandKit,
  angleDeg = 3.5,
  contextHints?: { topic?: string; bullets?: string[] },
) {
  const pal = resolveBrandPalette(brandKit);
  const hay = `${brandKit.name || ''} ${brandKit.tagline || ''} ${contextHints?.topic || ''} ${(contextHints?.bullets || []).join(' ')}`.toLowerCase();
  const isLotification = isLotificationContext(hay);
  const isChurch = !isLotification && isChurchContext(hay);
  const isHealth = !isLotification && /clinic|medic|doctor|dental|dentist|farmacia|salud|paciente/.test(hay);

  const bw = 320;
  const bh = 620;
  const sx = w / bw;
  const sy = h / bh;

  ctx.save();
  ctx.translate(x + w / 2, y + h / 2);
  ctx.rotate((angleDeg * Math.PI) / 180);
  ctx.scale(sx, sy);
  ctx.translate(-bw / 2, -bh / 2);

  // Dark sleek phone chassis + crisp luminous rim
  ctx.shadowColor = 'rgba(7, 22, 64, 0.36)';
  ctx.shadowBlur = 46;
  ctx.shadowOffsetY = 20;
  drawRoundedRect(ctx, 0, 0, bw, bh, 48);
  ctx.fillStyle = '#0B1020';
  ctx.fill();
  ctx.shadowBlur = 0;
  ctx.shadowOffsetY = 0;
  ctx.strokeStyle = 'rgba(255,255,255,0.65)';
  ctx.lineWidth = 3;
  ctx.stroke();

  const pad = 11;
  const iw = bw - pad * 2;
  const ih = bh - pad * 2;
  drawRoundedRect(ctx, pad, pad, iw, ih, 38);
  ctx.fillStyle = '#FFFFFF';
  ctx.fill();

  ctx.save();
  drawRoundedRect(ctx, pad, pad, iw, ih, 38);
  ctx.clip();

  // Dynamic Island pill
  drawRoundedRect(ctx, bw / 2 - 38, pad + 10, 76, 16, 8);
  ctx.fillStyle = '#0B1020';
  ctx.fill();

  // App header banner
  ctx.fillStyle = '#F8FAFC';
  ctx.fillRect(pad, pad, iw, 96);
  ctx.font = '800 16px "Plus Jakarta Sans", "Segoe UI", system-ui, sans-serif';
  ctx.fillStyle = pal.darkInk;
  ctx.fillText(pal.cleanName, pad + 20, pad + 56);
  ctx.font = '600 11px "Plus Jakarta Sans", "Segoe UI", system-ui, sans-serif';
  ctx.fillStyle = '#64748B';
  ctx.fillText(
    isLotification
      ? 'Mapa de lotes y cobranza'
      : isChurch
        ? 'Gestión ministerial en vivo'
        : isHealth
          ? 'Agenda clínica en vivo'
          : 'Control total en vivo',
    pad + 20,
    pad + 76,
  );

  // Active status chip
  drawRoundedRect(ctx, pad + iw - 74, pad + 42, 56, 22, 11);
  ctx.fillStyle = '#DCFCE7';
  ctx.fill();
  ctx.font = '800 10px "Plus Jakarta Sans", "Segoe UI", system-ui, sans-serif';
  ctx.fillStyle = '#15803D';
  ctx.textAlign = 'center';
  ctx.fillText('ACTIVO', pad + iw - 46, pad + 57);
  ctx.textAlign = 'left';

  // Primary gradient hero card inside phone (qualitative workflow status — ZERO unapproved stats!)
  drawRoundedRect(ctx, pad + 18, pad + 110, iw - 36, 118, 20);
  ctx.fillStyle = makeBrandLinearGradient(ctx, pad + 18, pad + 110, pad + iw - 18, pad + 228, pal.gradStops);
  ctx.fill();
  ctx.font = '700 12px "Plus Jakarta Sans", "Segoe UI", system-ui, sans-serif';
  ctx.fillStyle = 'rgba(255,255,255,0.88)';
  ctx.fillText(
    isLotification ? 'Lotificación en Vivo' : isChurch ? 'Coordinación Ministerial' : isHealth ? 'Agenda Clínica' : 'Flujo en Vivo',
    pad + 34,
    pad + 138,
  );
  ctx.font = '900 26px "Plus Jakarta Sans", "Segoe UI", system-ui, sans-serif';
  ctx.fillStyle = '#FFFFFF';
  ctx.fillText(
    isLotification ? 'Cierre en orden' : isChurch ? 'Turnos en orden' : isHealth ? 'Citas confirmadas' : 'Stock y DTE al día',
    pad + 34,
    pad + 178,
  );
  ctx.font = '600 12px "Plus Jakarta Sans", "Segoe UI", system-ui, sans-serif';
  ctx.fillStyle = 'rgba(255,255,255,0.92)';
  ctx.fillText(
    isLotification
      ? 'Ventas y administración conectados'
      : isChurch
        ? 'Equipos listos antes del domingo'
        : isHealth
          ? 'Pacientes atendidos a tiempo'
          : 'Existencia verificada en tiempo real',
    pad + 34,
    pad + 206,
  );

  // 2x2 clean operational workflow tiles inside app (ZERO fake percentages or dollar amounts!)
  const tiles = isLotification
    ? [
        { t: 'Lote A-01', v: 'Disponible', color: '#16A34A' },
        { t: 'Lote A-02', v: 'Reservado', color: '#D97706' },
        { t: 'Lote A-03', v: 'Vendido', color: '#DC2626' },
        { t: 'Cobranza', v: 'Al día ✓', color: pal.primary },
      ]
    : isChurch
    ? [
        { t: 'Turnos Domingo', v: 'Confirmados ✓', color: pal.primary },
        { t: 'Voluntarios', v: 'Asignados', color: pal.primary },
        { t: 'Recordatorios', v: 'Automáticos', color: pal.primary },
        { t: 'Equipos', v: 'Al día ✓', color: pal.primary },
      ]
    : isHealth
      ? [
          { t: 'Citas Hoy', v: 'Confirmadas ✓', color: pal.primary },
          { t: 'Expedientes', v: 'En pantalla', color: pal.primary },
          { t: 'Recordatorios', v: 'Automáticos', color: pal.primary },
          { t: 'Seguimiento', v: 'Al día', color: pal.primary },
        ]
      : [
          { t: 'Existencia', v: 'Verificada ✓', color: pal.primary },
          { t: 'Ventas POS', v: 'Conectado', color: pal.primary },
          { t: 'Factura DTE', v: 'Emitida ✓', color: pal.primary },
          { t: 'Reportes', v: 'En vivo', color: pal.primary },
        ];
  const tileW = (iw - 48) / 2;
  tiles.forEach((tl, idx) => {
    const col = idx % 2;
    const row = Math.floor(idx / 2);
    const tx = pad + 18 + col * (tileW + 12);
    const ty = pad + 244 + row * 102;
    const dotCol = tl.color || pal.primary;
    drawRoundedRect(ctx, tx, ty, tileW, 88, 16);
    ctx.fillStyle = '#F8FAFC';
    ctx.fill();
    ctx.strokeStyle = isLotification ? rgba(dotCol, 0.45) : '#E2E8F0';
    ctx.lineWidth = isLotification ? 1.8 : 1.4;
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(tx + 24, ty + 28, 11, 0, Math.PI * 2);
    ctx.fillStyle = rgba(dotCol, 0.16);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(tx + 24, ty + 28, 5, 0, Math.PI * 2);
    ctx.fillStyle = dotCol;
    ctx.fill();

    ctx.font = '800 13px "Plus Jakarta Sans", "Segoe UI", system-ui, sans-serif';
    ctx.fillStyle = '#0F172A';
    ctx.fillText(tl.t, tx + 14, ty + 58, tileW - 22);
    ctx.font = '700 11.5px "Plus Jakarta Sans", "Segoe UI", system-ui, sans-serif';
    ctx.fillStyle = dotCol;
    ctx.fillText(tl.v, tx + 14, ty + 76, tileW - 22);
  });

  // Bottom bar chart strip inside phone
  drawRoundedRect(ctx, pad + 18, pad + 458, iw - 36, 112, 16);
  ctx.fillStyle = '#F8FAFC';
  ctx.fill();
  ctx.strokeStyle = '#E2E8F0';
  ctx.stroke();
  const bars = [0.38, 0.55, 0.48, 0.72, 0.85, 0.96];
  bars.forEach((b, i) => {
    const bx = pad + 34 + i * 38;
    const bhBar = Math.round(68 * b);
    drawRoundedRect(ctx, bx, pad + 554 - bhBar, 24, bhBar, 6);
    ctx.fillStyle = i >= 4 ? makeBrandLinearGradient(ctx, bx, pad + 486, bx, pad + 554, pal.gradStops) : rgba(pal.primary, 0.28);
    ctx.fill();
  });

  ctx.restore();
  ctx.restore();
}

function drawSlideBadge(ctx: CanvasRenderingContext2D, width: number, slideBadge?: string) {
  if (!slideBadge) return;
  ctx.save();
  drawRoundedRect(ctx, width - 190, 52, 128, 46, 23);
  ctx.fillStyle = 'rgba(7, 22, 64, 0.86)';
  ctx.fill();
  ctx.font = '800 21px "Plus Jakarta Sans", "Segoe UI", system-ui, sans-serif';
  ctx.fillStyle = '#FFFFFF';
  ctx.textAlign = 'center';
  ctx.fillText(slideBadge, width - 126, 82);
  ctx.restore();
}

interface FlyerRenderParams {
  brandKit: CreativeBrandKit;
  kicker: string;
  headline: string;
  subheadline: string;
  bullets: string[];
  cta: string;
  photoImg: HTMLImageElement | null;
  logoImg: HTMLImageElement | null;
  logoWhiteImg: HTMLImageElement | null;
  slideBadge?: string;
  style: ConcreteVisualStyle;
  creativeFinish?: CreativeFinish;
  logoPosition?: LogoPosition;
  logoScale?: number;
}

/**
 * STYLE 1 (`bright_wave`) — CLAUDE EDITORIAL LUMINOSO + TABLET 3D (Exact Claude FLY01 / FLY05 / FLY08 heroRight!)
 * Real human photo softly blended on upper-right into luminous pearl-white canvas + crisp left typography +
 * 3 white glassmorphism benefit cards + tilted 3D software tablet bottom-right + clean white CTA footer bar.
 */
function paintBrightWave4x5(ctx: CanvasRenderingContext2D, width: number, height: number, p: FlyerRenderParams) {
  const finish = p.creativeFinish || 'limpio';
  const pal = resolveBrandPalette(p.brandKit, finish);
  const headline = normalizeDisplayBrandCopy(p.headline);
  const subheadline = normalizeDisplayBrandCopy(p.subheadline);
  const kicker = normalizeDisplayBrandCopy(p.kicker || pal.cleanName).toUpperCase().slice(0, 34);
  const isChurch = isChurchContext(`${pal.cleanName} ${headline} ${subheadline}`);

  // 1. Bright pearl-white / warm-Swiss base
  ctx.fillStyle = pal.canvasBg;
  ctx.fillRect(0, 0, width, height);

  // 2. Real human photo framed cleanly on RIGHT 76% with lighter fade so footage stays crisp & bright
  if (p.photoImg) {
    drawCoverPhoto(ctx, p.photoImg, 260, 0, width - 260, Math.round(height * 0.78), 0.36, 0.2);

    const leftMelt = ctx.createLinearGradient(0, 0, width * 0.64, 0);
    leftMelt.addColorStop(0, pal.canvasBg);
    leftMelt.addColorStop(0.40, pal.canvasBg);
    leftMelt.addColorStop(0.66, rgba(pal.canvasBg, finish === 'sobrio' ? 0.88 : 0.74));
    leftMelt.addColorStop(0.86, rgba(pal.canvasBg, 0.12));
    leftMelt.addColorStop(1, rgba(pal.canvasBg, 0));
    ctx.fillStyle = leftMelt;
    ctx.fillRect(0, 0, width * 0.68, Math.round(height * 0.8));

    const bottomMelt = ctx.createLinearGradient(0, height * 0.54, 0, height * 0.82);
    bottomMelt.addColorStop(0, rgba(pal.canvasBg, 0));
    bottomMelt.addColorStop(0.68, rgba(pal.canvasBg, 0.86));
    bottomMelt.addColorStop(1, pal.canvasBg);
    ctx.fillStyle = bottomMelt;
    ctx.fillRect(0, height * 0.54, width, height * 0.34);
  }

  if (finish === 'sobrio') {
    ctx.fillStyle = pal.primary;
    ctx.fillRect(0, 0, width, 8);
  } else {
    drawLuminousOrbs(ctx, width, height, pal.orbLeft, pal.orbRight);
    drawCurvedBrandRibbon(ctx, width, height, pal.gradStops);
  }

  // 3. Crisp Logo top-left
  drawBrandLockup(ctx, p.brandKit, p.logoImg, p.logoWhiteImg, 54, 48, 'light_clean', {
    canvasW: width,
    canvasH: height,
    logoPosition: p.logoPosition,
    logoScale: p.logoScale,
  });
  drawSlideBadge(ctx, width, p.slideBadge);

  // 4. Tinted pill kicker
  ctx.font = '800 20px "Plus Jakarta Sans", "Segoe UI", system-ui, sans-serif';
  const kW = Math.min(520, Math.max(180, ctx.measureText(kicker).width + 44));
  drawRoundedRect(ctx, 54, 150, kW, 42, 21);
  ctx.fillStyle = pal.tintBg;
  ctx.fill();
  ctx.fillStyle = pal.primary;
  ctx.fillText(kicker, 76, 178);

  // 5. Bold dark-navy + brand-gradient headline on left
  const headSize = headline.length > 40 ? 54 : headline.length > 30 ? 60 : 66;
  ctx.font = `800 ${headSize}px "Plus Jakarta Sans", "Segoe UI", system-ui, sans-serif`;
  const headLines = wrapTextLines(ctx, headline, 585, 3);
  const afterHeadY = drawHeadlineWithBrandAccent(ctx, headLines, 54, 256, headSize, 6, pal);

  // 6. Crisp slate subheadline
  ctx.font = '600 28px "Plus Jakarta Sans", "Segoe UI", system-ui, sans-serif';
  ctx.fillStyle = '#475569';
  const subLines = wrapTextLines(ctx, subheadline, 520, 3);
  subLines.forEach((ln, idx) => {
    ctx.fillText(ln, 54, afterHeadY + 12 + idx * 36);
  });

  // 7. 3 Clean white glassmorphism icon pills on lower-left (exact Claude FLY01/FLY05/FLY08!)
  const rowIcons: AgencyIconKind[] = isChurch ? ['heart', 'users', 'check_shield'] : ['chart_up', 'cube', 'check_shield'];
  const pillX = 54;
  const pillW = 455;
  const pillH = 92;
  const pillStartY = 694;
  p.bullets.slice(0, 3).forEach((rawB, idx) => {
    const b = normalizeDisplayBrandCopy(rawB);
    const py = pillStartY + idx * (pillH + 16);
    ctx.save();
    ctx.shadowColor = 'rgba(7, 22, 64, 0.10)';
    ctx.shadowBlur = 26;
    ctx.shadowOffsetY = 10;
    drawRoundedRect(ctx, pillX, py, pillW, pillH, 22);
    ctx.fillStyle = 'rgba(255,255,255,0.96)';
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.shadowOffsetY = 0;
    ctx.strokeStyle = rgba(pal.primary, 0.14);
    ctx.lineWidth = 1.6;
    ctx.stroke();

    drawRoundedRect(ctx, pillX + 16, py + 18, 56, 56, 16);
    ctx.fillStyle = pal.tintBg;
    ctx.fill();
    drawAgencyIcon(ctx, rowIcons[idx % rowIcons.length], pillX + 44, py + 46, 34, pal.primary);

    const bSize = b.length > 28 ? 22 : 25;
    ctx.font = `800 ${bSize}px "Plus Jakarta Sans", "Segoe UI", system-ui, sans-serif`;
    ctx.fillStyle = pal.darkInk;
    const bLines = wrapTextLines(ctx, b, pillW - 108, 2);
    const step = bSize + 5;
    const ty = py + pillH / 2 - ((bLines.length - 1) * step) / 2 + bSize * 0.34;
    bLines.forEach((bl, li) => ctx.fillText(bl, pillX + 88, ty + li * step));
    ctx.restore();
  });

  // 8. Tilted 3D Software Tablet Mockup on lower-right
  drawSoftwareTabletMockup(ctx, 540, 720, 520, 355, p.brandKit, -2.4, {
    topic: `${headline} ${subheadline}`,
    bullets: p.bullets,
  });

  // 9. Crisp white bottom CTA footer bar
  drawCleanFooterBar(ctx, width, height, p.cta, pal);
}

/**
 * STYLE 2 (`glass_cards`) — CLAUDE FOTO REAL + 3 TARJETAS FLOTANTES (Exact Claude FLY02 / FLY03 / FLY09 splitPills!)
 * Top 52% crisp bright REAL human photograph + floating white brand pill + 3 glassmorphism feature cards right +
 * Bottom 48% pure luminous pearl-white typography block + crisp white CTA footer bar.
 */
function paintGlassCards4x5(ctx: CanvasRenderingContext2D, width: number, height: number, p: FlyerRenderParams) {
  const finish = p.creativeFinish || 'dinamico_comercial';
  const pal = resolveBrandPalette(p.brandKit, finish);
  const headline = normalizeDisplayBrandCopy(p.headline);
  const subheadline = normalizeDisplayBrandCopy(p.subheadline);
  const kicker = normalizeDisplayBrandCopy(p.kicker || pal.cleanName).toUpperCase().slice(0, 34);
  const isChurch = isChurchContext(`${pal.cleanName} ${headline} ${subheadline}`);

  ctx.fillStyle = pal.canvasBg;
  ctx.fillRect(0, 0, width, height);

  // 1. Bright crisp REAL human photograph in top 52% (lighter top veil for maximum footage clarity!)
  const photoH = 710;
  if (p.photoImg) {
    drawCoverPhoto(ctx, p.photoImg, 0, 0, width, photoH, 0.38, 0.2);
    const fade = ctx.createLinearGradient(0, 0, 0, photoH);
    fade.addColorStop(0, 'rgba(7, 22, 64, 0.10)');
    fade.addColorStop(0.48, 'rgba(7, 22, 64, 0)');
    fade.addColorStop(0.84, rgba(pal.canvasBg, 0.52));
    fade.addColorStop(1, pal.canvasBg);
    ctx.fillStyle = fade;
    ctx.fillRect(0, 0, width, photoH);
  }

  if (finish === 'sobrio') {
    ctx.fillStyle = pal.primary;
    ctx.fillRect(0, 0, width, 8);
  } else {
    drawLuminousOrbs(ctx, width, height, pal.orbLeft, pal.orbRight);
    drawCurvedBrandRibbon(ctx, width, height, pal.gradStops);
  }

  // 2. White floating Logo pill top-left
  drawBrandLockup(ctx, p.brandKit, p.logoImg, p.logoWhiteImg, 48, 46, 'white_pill', {
    canvasW: width,
    canvasH: height,
    logoPosition: p.logoPosition,
    logoScale: p.logoScale,
  });
  drawSlideBadge(ctx, width, p.slideBadge);

  // 3. 3 Frosted-white floating feature cards on right over photo (exact Claude FLY02/FLY03/FLY09!)
  const cardIcons: AgencyIconKind[] = isChurch ? ['heart', 'users', 'check_shield'] : ['cart', 'chart_up', 'cube'];
  const cX = 602;
  const cW = 430;
  const cH = 108;
  const cStartY = 220;
  p.bullets.slice(0, 3).forEach((rawB, idx) => {
    const b = normalizeDisplayBrandCopy(rawB);
    const cy = cStartY + idx * (cH + 18);
    ctx.save();
    ctx.shadowColor = 'rgba(7, 22, 64, 0.22)';
    ctx.shadowBlur = 32;
    ctx.shadowOffsetY = 12;
    drawRoundedRect(ctx, cX, cy, cW, cH, 26);
    ctx.fillStyle = 'rgba(255,255,255,0.95)';
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.shadowOffsetY = 0;
    ctx.strokeStyle = 'rgba(255,255,255,0.98)';
    ctx.lineWidth = 2;
    ctx.stroke();

    drawRoundedRect(ctx, cX + 18, cy + 24, 60, 60, 16);
    ctx.fillStyle = pal.tintBg;
    ctx.fill();
    drawAgencyIcon(ctx, cardIcons[idx % cardIcons.length], cX + 48, cy + 54, 36, pal.primary);

    const bSize = b.length > 26 ? 23 : 27;
    ctx.font = `800 ${bSize}px "Plus Jakarta Sans", "Segoe UI", system-ui, sans-serif`;
    ctx.fillStyle = pal.darkInk;
    const bLines = wrapTextLines(ctx, b, cW - 114, 2);
    const step = bSize + 5;
    const ty = cy + cH / 2 - ((bLines.length - 1) * step) / 2 + bSize * 0.34;
    bLines.forEach((bl, li) => ctx.fillText(bl, cX + 96, ty + li * step));
    ctx.restore();
  });

  // 4. Pure pearl-white lower typography block (huge crisp readability!)
  ctx.font = '800 21px "Plus Jakarta Sans", "Segoe UI", system-ui, sans-serif';
  const kW = Math.min(540, Math.max(190, ctx.measureText(kicker).width + 46));
  drawRoundedRect(ctx, 54, 720, kW, 44, 22);
  ctx.fillStyle = pal.tintBg;
  ctx.fill();
  ctx.fillStyle = pal.primary;
  ctx.fillText(kicker, 76, 750);

  const headSize = headline.length > 38 ? 60 : 70;
  ctx.font = `800 ${headSize}px "Plus Jakarta Sans", "Segoe UI", system-ui, sans-serif`;
  const headLines = wrapTextLines(ctx, headline, width - 112, 2);
  const afterHeadY = drawHeadlineWithBrandAccent(ctx, headLines, 54, 844, headSize, 8, pal);

  ctx.font = '600 31px "Plus Jakarta Sans", "Segoe UI", system-ui, sans-serif';
  ctx.fillStyle = '#475569';
  const subLines = wrapTextLines(ctx, subheadline, width - 116, 2);
  subLines.forEach((ln, idx) => {
    ctx.fillText(ln, 54, afterHeadY + 18 + idx * 42);
  });

  // 5. Crisp white bottom CTA footer bar
  drawCleanFooterBar(ctx, width, height, p.cta, pal);
}

/**
 * STYLE 3 (`editorial_pro`) — CLAUDE TABLERO PRO + RETRATO CIRCULAR REAL (Exact Claude FLY04 / FLY07 / FLY10 tabletShowcase!)
 * Pure bright luminous pearl-white canvas + crisp logo + headline + circular real-people photo badge +
 * large razor-sharp 3D Software Tablet centered + 3 horizontal white benefit pills + clean white CTA footer bar.
 */
function paintEditorialPro4x5(ctx: CanvasRenderingContext2D, width: number, height: number, p: FlyerRenderParams) {
  const finish = p.creativeFinish || 'sobrio';
  const pal = resolveBrandPalette(p.brandKit, finish);
  const headline = normalizeDisplayBrandCopy(p.headline);
  const subheadline = normalizeDisplayBrandCopy(p.subheadline);
  const kicker = normalizeDisplayBrandCopy(p.kicker || pal.cleanName).toUpperCase().slice(0, 34);
  const isChurch = isChurchContext(`${pal.cleanName} ${headline} ${subheadline}`);

  ctx.fillStyle = pal.canvasBg;
  ctx.fillRect(0, 0, width, height);
  if (finish === 'sobrio') {
    ctx.fillStyle = pal.primary;
    ctx.fillRect(0, 0, width, 8);
  } else {
    drawLuminousOrbs(ctx, width, height, pal.orbLeft, pal.orbRight);
    drawCurvedBrandRibbon(ctx, width, height, pal.gradStops);
  }

  // 1. Crisp official Logo top-left
  drawBrandLockup(ctx, p.brandKit, p.logoImg, p.logoWhiteImg, 54, 46, 'light_clean', {
    canvasW: width,
    canvasH: height,
    logoPosition: p.logoPosition,
    logoScale: p.logoScale,
  });
  drawSlideBadge(ctx, width, p.slideBadge);

  // 2. Top-left Kicker + Headline + Subtitle alongside Circular Real Human Photo Badge on top-right
  ctx.font = '800 20px "Plus Jakarta Sans", "Segoe UI", system-ui, sans-serif';
  const kW = Math.min(480, Math.max(170, ctx.measureText(kicker).width + 40));
  drawRoundedRect(ctx, 54, 148, kW, 40, 20);
  ctx.fillStyle = pal.tintBg;
  ctx.fill();
  ctx.fillStyle = pal.primary;
  ctx.fillText(kicker, 74, 175);

  const headSize = headline.length > 36 ? 52 : 60;
  ctx.font = `800 ${headSize}px "Plus Jakarta Sans", "Segoe UI", system-ui, sans-serif`;
  const headLines = wrapTextLines(ctx, headline, 690, 2);
  const afterHeadY = drawHeadlineWithBrandAccent(ctx, headLines, 54, 248, headSize, 6, pal);

  ctx.font = '600 26px "Plus Jakarta Sans", "Segoe UI", system-ui, sans-serif';
  ctx.fillStyle = '#475569';
  const subLines = wrapTextLines(ctx, subheadline, 690, 2);
  subLines.forEach((ln, idx) => {
    ctx.fillText(ln, 54, afterHeadY + 12 + idx * 35);
  });

  // Circular REAL Photo Portrait Badge on top-right (exact Claude FLY04 / FLY07 / FLY10!)
  const cx = width - 166;
  const cy = 278;
  const rad = 112;
  ctx.save();
  ctx.shadowColor = 'rgba(7, 22, 64, 0.22)';
  ctx.shadowBlur = 32;
  ctx.shadowOffsetY = 12;
  ctx.beginPath();
  ctx.arc(cx, cy, rad + 8, 0, Math.PI * 2);
  ctx.fillStyle = '#FFFFFF';
  ctx.fill();
  ctx.shadowBlur = 0;
  ctx.shadowOffsetY = 0;
  ctx.strokeStyle = rgba(pal.primary, 0.28);
  ctx.lineWidth = 4;
  ctx.stroke();

  if (p.photoImg) {
    ctx.beginPath();
    ctx.arc(cx, cy, rad, 0, Math.PI * 2);
    ctx.clip();
    drawCoverPhoto(ctx, p.photoImg, cx - rad, cy - rad, rad * 2, rad * 2, 0.5, 0.22);
  }
  ctx.restore();

  // 3. Large Razor-Sharp 3D Dashboard Tablet centered
  drawSoftwareTabletMockup(ctx, 64, 496, 952, 545, p.brandKit, 0, {
    topic: `${headline} ${subheadline}`,
    bullets: p.bullets,
  });

  // 4. 3 Horizontal Crisp White Benefit Pills under the tablet
  const pillIcons: AgencyIconKind[] = isChurch ? ['heart', 'users', 'check_shield'] : ['check_shield', 'document_dte', 'chart_up'];
  const gridX = 54;
  const gap = 14;
  const colW = (width - 108 - gap * 2) / 3;
  const rowY = 1078;
  const rowH = 74;
  p.bullets.slice(0, 3).forEach((rawB, idx) => {
    const b = normalizeDisplayBrandCopy(rawB);
    const px = gridX + idx * (colW + gap);
    ctx.save();
    ctx.shadowColor = 'rgba(7, 22, 64, 0.08)';
    ctx.shadowBlur = 20;
    ctx.shadowOffsetY = 8;
    drawRoundedRect(ctx, px, rowY, colW, rowH, 18);
    ctx.fillStyle = '#FFFFFF';
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.shadowOffsetY = 0;
    ctx.strokeStyle = rgba(pal.primary, 0.14);
    ctx.lineWidth = 1.5;
    ctx.stroke();

    drawAgencyIcon(ctx, pillIcons[idx % pillIcons.length], px + 28, rowY + rowH / 2, 26, pal.primary);
    ctx.font = '800 19px "Plus Jakarta Sans", "Segoe UI", system-ui, sans-serif';
    ctx.fillStyle = pal.darkInk;
    const bLines = wrapTextLines(ctx, b, colW - 60, 2);
    const ty = rowY + rowH / 2 - ((bLines.length - 1) * 23) / 2 + 7;
    bLines.forEach((bl, li) => ctx.fillText(bl, px + 50, ty + li * 23));
    ctx.restore();
  });

  // 5. Crisp white bottom CTA footer bar
  drawCleanFooterBar(ctx, width, height, p.cta, pal);
}

/**
 * STYLE 4 (`cinema_ribbon`) — CLAUDE PORTADA LUMINOSA + APP MÓVIL 3D (Exact Claude HOJA_PORTADAS_R01_R11 adapted to 4:5!)
 * Bright top REAL candid photograph fading into pearl-white + tilted 3D iPhone App mockup on right +
 * floating white logo pill + icon badge chip + huge uppercase navy & gradient headline + glowing CTA pill + domain!
 */
function paintCinemaRibbon4x5(ctx: CanvasRenderingContext2D, width: number, height: number, p: FlyerRenderParams) {
  const finish = p.creativeFinish || 'dinamico_comercial';
  const pal = resolveBrandPalette(p.brandKit, finish);
  const headline = normalizeDisplayBrandCopy(p.headline).toUpperCase();
  const subheadline = normalizeDisplayBrandCopy(p.subheadline);
  const kicker = normalizeDisplayBrandCopy(p.kicker || pal.cleanName).toUpperCase().slice(0, 28);
  const isChurch = isChurchContext(`${pal.cleanName} ${headline} ${subheadline}`);

  ctx.fillStyle = pal.canvasBg;
  ctx.fillRect(0, 0, width, height);

  // 1. Top 56% crisp REAL candid human photo fading cleanly into canvas (reduced dulling scrim!)
  const photoH = 770;
  if (p.photoImg) {
    drawCoverPhoto(ctx, p.photoImg, 0, 0, width, photoH, 0.35, 0.2);
    const fade = ctx.createLinearGradient(0, 0, 0, photoH);
    fade.addColorStop(0, 'rgba(7, 22, 64, 0.12)');
    fade.addColorStop(0.35, 'rgba(7, 22, 64, 0)');
    fade.addColorStop(0.74, rgba(pal.canvasBg, 0.16));
    fade.addColorStop(1, pal.canvasBg);
    ctx.fillStyle = fade;
    ctx.fillRect(0, 0, width, photoH);
  }

  if (finish === 'sobrio') {
    ctx.fillStyle = pal.primary;
    ctx.fillRect(0, 0, width, 8);
  } else {
    drawLuminousOrbs(ctx, width, height, pal.orbLeft, pal.orbRight);
  }

  // 2. White pill official logo top-left
  drawBrandLockup(ctx, p.brandKit, p.logoImg, p.logoWhiteImg, 54, 52, 'white_pill', {
    canvasW: width,
    canvasH: height,
    logoPosition: p.logoPosition,
    logoScale: p.logoScale,
  });
  drawSlideBadge(ctx, width, p.slideBadge);

  // 3. Angled 3D Mobile App Mockup on upper-right (exact Claude HOJA_PORTADAS_R01_R11!)
  drawMobileAppPhoneMockup(ctx, 645, 96, 370, 680, p.brandKit, 3.8, {
    topic: `${headline} ${subheadline}`,
    bullets: p.bullets,
  });

  // 4. Floating white topic chip with gradient icon (exact Claude Thumb!)
  const chipY = 738;
  ctx.font = '800 24px "Plus Jakarta Sans", "Segoe UI", system-ui, sans-serif';
  const chipW = Math.min(540, Math.max(220, ctx.measureText(kicker).width + 92));
  ctx.save();
  ctx.shadowColor = rgba(pal.primary, 0.20);
  ctx.shadowBlur = 24;
  ctx.shadowOffsetY = 8;
  drawRoundedRect(ctx, 56, chipY, chipW, 56, 28);
  ctx.fillStyle = '#FFFFFF';
  ctx.fill();
  ctx.shadowBlur = 0;
  ctx.shadowOffsetY = 0;
  ctx.strokeStyle = rgba(pal.primary, 0.14);
  ctx.lineWidth = 1.6;
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(88, chipY + 28, 19, 0, Math.PI * 2);
  ctx.fillStyle = makeBrandLinearGradient(ctx, 69, chipY + 9, 107, chipY + 47, pal.gradStops);
  ctx.fill();
  drawAgencyIcon(ctx, isChurch ? 'heart' : 'check_shield', 88, chipY + 28, 22, '#FFFFFF');

  ctx.fillStyle = makeBrandLinearGradient(ctx, 118, chipY, 118 + chipW - 80, chipY + 56, pal.gradStops);
  ctx.fillText(kicker, 118, chipY + 37);
  ctx.restore();

  // 5. Huge bold uppercase Navy + Brand-Gradient Headline
  const headSize = headline.length > 36 ? 62 : 74;
  ctx.font = `800 ${headSize}px "Plus Jakarta Sans", "Segoe UI", system-ui, sans-serif`;
  const headLines = wrapTextLines(ctx, headline, width - 116, 2);
  const afterHeadY = drawHeadlineWithBrandAccent(ctx, headLines, 56, 876, headSize, 6, pal);

  // 6. Clean slate subtitle
  ctx.font = '600 32px "Plus Jakarta Sans", "Segoe UI", system-ui, sans-serif';
  ctx.fillStyle = '#475569';
  const subLines = wrapTextLines(ctx, subheadline, width - 116, 2);
  subLines.forEach((ln, idx) => {
    ctx.fillText(ln, 56, afterHeadY + 18 + idx * 42);
  });

  // 7. Glowing Brand-Gradient CTA Pill + Domain beside it (exact Claude HOJA_PORTADAS lockup!)
  const ctaY = height - 150;
  const cleanCta = normalizeDisplayBrandCopy(p.cta || p.brandKit?.default_cta || 'Solicite una demo').toUpperCase().slice(0, 42);
  ctx.font = `800 ${cleanCta.length > 28 ? 24 : 30}px "Plus Jakarta Sans", "Segoe UI", system-ui, sans-serif`;
  const btnW = Math.min(560, Math.max(320, ctx.measureText(cleanCta).width + 80));
  const btnH = 74;
  ctx.save();
  ctx.shadowColor = rgba(pal.primary, 0.36);
  ctx.shadowBlur = 28;
  ctx.shadowOffsetY = 10;
  drawRoundedRect(ctx, 56, ctaY, btnW, btnH, 37);
  ctx.fillStyle = makeBrandLinearGradient(ctx, 56, ctaY, 56 + btnW, ctaY + btnH, pal.gradStops);
  ctx.fill();
  ctx.shadowBlur = 0;
  ctx.shadowOffsetY = 0;
  ctx.fillStyle = '#FFFFFF';
  ctx.textAlign = 'center';
  ctx.fillText(cleanCta, 56 + btnW / 2, ctaY + 48, btnW - 36);
  ctx.textAlign = 'left';

  ctx.font = '800 34px "Plus Jakarta Sans", "Segoe UI", system-ui, sans-serif';
  ctx.fillStyle = pal.darkInk;
  ctx.fillText(pal.domainLabel, 56 + btnW + 26, ctaY + 49, width - (56 + btnW + 76));
  ctx.restore();

  ctx.font = '600 16px "Plus Jakarta Sans", "Segoe UI", system-ui, sans-serif';
  ctx.fillStyle = '#64748B';
  ctx.textAlign = 'right';
  ctx.fillText(`Imagen ilustrativa · ${pal.cleanName}`, width - 56, height - 24);
  ctx.textAlign = 'left';
}

async function renderStyledFlyer4x5(params: FlyerRenderParams): Promise<Blob> {
  const width = 1080;
  const height = 1350;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D unavailable');

  if (params.style === 'cinema_ribbon') {
    paintCinemaRibbon4x5(ctx, width, height, params);
  } else if (params.style === 'bright_wave') {
    paintBrightWave4x5(ctx, width, height, params);
  } else if (params.style === 'glass_cards') {
    paintGlassCards4x5(ctx, width, height, params);
  } else {
    paintEditorialPro4x5(ctx, width, height, params);
  }

  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (b) => (b ? resolve(b) : reject(new Error('No se pudo exportar Flyer HD'))),
      'image/jpeg',
      0.93,
    );
  });
}

/**
 * 1080×1920 Reel Cover (Local fallback & instant 0-credit Reel Cover repair in browser):
 * Exact Claude Thumb.tsx Luminous Pearl-White Standard (HOJA_PORTADAS_R01_R11 & ARIAS_ERP_R01_PORTADA):
 * REAL video frame or REAL photograph on upper 58% + angled 3D Mobile App screen + floating white logo pill +
 * luminous pearl-white lower half + badge chip + uppercase navy & brand-gradient headline + glowing CTA pill!
 */
export async function renderReelCover9x16(params: {
  brandKit: CreativeBrandKit;
  kicker: string;
  headline: string;
  subheadline: string;
  cta: string;
  photoImg: HTMLImageElement | null;
  logoImg: HTMLImageElement | null;
  logoWhiteImg: HTMLImageElement | null;
  logoPosition?: LogoPosition;
  logoScale?: number;
}): Promise<Blob> {
  const { brandKit, kicker, headline, subheadline, cta, photoImg, logoImg, logoWhiteImg, logoPosition, logoScale } = params;
  const width = 1080;
  const height = 1920;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D unavailable');

  const pal = resolveBrandPalette(brandKit);
  const cleanHead = normalizeDisplayBrandCopy(headline).toUpperCase();
  const cleanSub = normalizeDisplayBrandCopy(subheadline);
  const cleanKicker = normalizeDisplayBrandCopy(kicker || pal.cleanName).toUpperCase().slice(0, 28);
  const isChurch = isChurchContext(`${pal.cleanName} ${cleanHead} ${cleanSub}`);

  // 1. Pearl-white luminous base (#F7F8FC)
  ctx.fillStyle = pal.canvasBg;
  ctx.fillRect(0, 0, width, height);

  // 2. Top 60% REAL photo/video frame fading smoothly into pearl-white
  const photoH = 1150;
  if (photoImg) {
    drawCoverPhoto(ctx, photoImg, 0, 0, width, photoH, 0.36, 0.18);
    const fade = ctx.createLinearGradient(0, 0, 0, photoH);
    fade.addColorStop(0, 'rgba(7, 22, 64, 0.26)');
    fade.addColorStop(0.28, 'rgba(7, 22, 64, 0)');
    fade.addColorStop(0.62, rgba(pal.canvasBg, 0.12));
    fade.addColorStop(0.86, rgba(pal.canvasBg, 0.90));
    fade.addColorStop(1, pal.canvasBg);
    ctx.fillStyle = fade;
    ctx.fillRect(0, 0, width, photoH);
  }

  drawLuminousOrbs(ctx, width, height, pal.orbLeft, pal.orbRight);
  drawCurvedBrandRibbon(ctx, width, height, pal.gradStops);

  // 3. Crisp floating white Brand Pill
  drawBrandLockup(ctx, brandKit, logoImg, logoWhiteImg, 60, 96, 'white_pill', {
    canvasW: width,
    canvasH: height,
    logoPosition,
    logoScale,
  });

  // 4. Angled 3D Mobile App Mockup on upper-right (exact Claude HOJA_PORTADAS_R01_R11!)
  drawMobileAppPhoneMockup(ctx, 560, 210, 455, 845, brandKit, 3.8, {
    topic: `${cleanHead} ${cleanSub}`,
  });

  // 5. Floating white chip with gradient shield/heart icon
  const chipY = 1085;
  ctx.font = '800 32px "Plus Jakarta Sans", "Segoe UI", system-ui, sans-serif';
  const chipW = Math.min(620, Math.max(260, ctx.measureText(cleanKicker).width + 114));
  ctx.save();
  ctx.shadowColor = rgba(pal.primary, 0.22);
  ctx.shadowBlur = 28;
  ctx.shadowOffsetY = 10;
  drawRoundedRect(ctx, 66, chipY, chipW, 74, 37);
  ctx.fillStyle = '#FFFFFF';
  ctx.fill();
  ctx.shadowBlur = 0;
  ctx.shadowOffsetY = 0;
  ctx.strokeStyle = rgba(pal.primary, 0.14);
  ctx.lineWidth = 2;
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(108, chipY + 37, 25, 0, Math.PI * 2);
  ctx.fillStyle = makeBrandLinearGradient(ctx, 83, chipY + 12, 133, chipY + 62, pal.gradStops);
  ctx.fill();
  drawAgencyIcon(ctx, isChurch ? 'heart' : 'check_shield', 108, chipY + 37, 28, '#FFFFFF');

  ctx.fillStyle = makeBrandLinearGradient(ctx, 148, chipY, 148 + chipW - 100, chipY + 74, pal.gradStops);
  ctx.fillText(cleanKicker, 148, chipY + 48);
  ctx.restore();

  // 6. Bold uppercase Navy + Gradient Headline (IG/FB 4:5 Safe Zone!)
  const headSize = cleanHead.length > 34 ? 76 : 94;
  ctx.font = `800 ${headSize}px "Plus Jakarta Sans", "Segoe UI", system-ui, sans-serif`;
  const lines = wrapTextLines(ctx, cleanHead, width - 130, 2);
  const afterHeadY = drawHeadlineWithBrandAccent(ctx, lines, 66, 1266, headSize, 10, pal);

  // 7. Clean slate subtitle
  ctx.font = '600 40px "Plus Jakarta Sans", "Segoe UI", system-ui, sans-serif';
  ctx.fillStyle = '#475569';
  const subLines = wrapTextLines(ctx, cleanSub, width - 132, 2);
  subLines.forEach((ln, i) => ctx.fillText(ln, 66, afterHeadY + 24 + i * 52));

  // 8. Glowing Brand-Gradient CTA Pill + Domain right beside it (exact Claude Thumb!)
  const ctaY = Math.min(1600, Math.max(afterHeadY + subLines.length * 52 + 46, 1525));
  const cleanCta = normalizeDisplayBrandCopy(cta || brandKit?.default_cta || 'Solicite una demo').toUpperCase().slice(0, 42);
  ctx.font = `800 ${cleanCta.length > 28 ? 28 : 35}px "Plus Jakarta Sans", "Segoe UI", system-ui, sans-serif`;
  const btnW = Math.min(600, Math.max(360, ctx.measureText(cleanCta).width + 92));
  const btnH = 82;

  ctx.save();
  ctx.shadowColor = rgba(pal.primary, 0.38);
  ctx.shadowBlur = 32;
  ctx.shadowOffsetY = 12;
  drawRoundedRect(ctx, 66, ctaY, btnW, btnH, 41);
  ctx.fillStyle = makeBrandLinearGradient(ctx, 66, ctaY, 66 + btnW, ctaY + btnH, pal.gradStops);
  ctx.fill();
  ctx.shadowBlur = 0;
  ctx.shadowOffsetY = 0;

  ctx.fillStyle = '#FFFFFF';
  ctx.textAlign = 'center';
  ctx.fillText(cleanCta, 66 + btnW / 2, ctaY + 53, btnW - 40);
  ctx.textAlign = 'left';

  ctx.font = '800 38px "Plus Jakarta Sans", "Segoe UI", system-ui, sans-serif';
  ctx.fillStyle = pal.darkInk;
  ctx.fillText(pal.domainLabel, 66 + btnW + 28, ctaY + 54, width - (66 + btnW + 90));
  ctx.restore();

  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (b) => (b ? resolve(b) : reject(new Error('No se pudo exportar Portada 9:16'))),
      'image/jpeg',
      0.93,
    );
  });
}

export function extractRealVideoFrameDataUrl(mp4Url: string, targetSecond = 2.4): Promise<string | null> {
  if (!mp4Url || !/^https?:\/\//i.test(mp4Url)) return Promise.resolve(null);
  return new Promise((resolve) => {
    const video = document.createElement('video');
    video.crossOrigin = 'anonymous';
    video.muted = true;
    video.playsInline = true;
    video.preload = 'auto';

    let settled = false;
    const finish = (val: string | null) => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      try {
        video.pause();
        video.removeAttribute('src');
        video.load();
      } catch {
        // ignore cleanup
      }
      resolve(val);
    };

    const timer = window.setTimeout(() => finish(null), 9000);

    video.onerror = () => finish(null);
    video.onloadedmetadata = () => {
      const dur = Number.isFinite(video.duration) && video.duration > 2 ? video.duration : 15;
      const safeSec = Math.min(Math.max(0.6, dur - 3.6), Math.max(0.6, targetSecond));
      try {
        video.currentTime = safeSec;
      } catch {
        finish(null);
      }
    };
    video.onseeked = () => {
      try {
        const vw = video.videoWidth || 720;
        const vh = video.videoHeight || 1280;
        const c = document.createElement('canvas');
        c.width = vw;
        c.height = vh;
        const ctx = c.getContext('2d');
        if (!ctx) return finish(null);
        ctx.drawImage(video, 0, 0, vw, vh);
        const dataUrl = c.toDataURL('image/jpeg', 0.92);
        finish(dataUrl.length > 5000 ? dataUrl : null);
      } catch {
        finish(null);
      }
    };
    video.src = mp4Url;
  });
}

export interface RenderedCreativeAsset {
  fileName: string;
  blob: Blob;
  previewDataUrl: string;
  label: string;
  resolvedPhotoUrl?: string;
}

export async function renderCreativeAssetsLocally(
  format: CreativeFormat,
  brief: CreativeBriefPayload,
  brandKit: CreativeBrandKit,
  options?: {
    topic?: string;
    objective?: string;
    customPhotoUrl?: string | null;
    visualStyle?: CreativeVisualStyle;
    creativeFinish?: CreativeFinish;
    variationSeed?: number;
    logoPosition?: LogoPosition;
    logoScale?: number;
    ignoreLegacyAiBackground?: boolean;
  },
): Promise<RenderedCreativeAsset[]> {
  const rawBriefBg = String(brief.background_image_url || '').trim();
  const isLegacyAiUrl =
    Boolean(brief.ai_photo_provider) || rawBriefBg.includes('/creative-agent/portraits/');
  const safeBriefBg =
    options?.ignoreLegacyAiBackground && isLegacyAiUrl ? null : rawBriefBg || null;

  const explicitPhoto = options?.customPhotoUrl ? options.customPhotoUrl : safeBriefBg;

  const stockUrl = pickCommercialStockPhoto(
    `${brandKit.name || ''} ${options?.topic || brief.headline || ''}`,
    `${brandKit.tagline || ''} ${options?.objective || brief.subheadline || ''}`,
    explicitPhoto,
    options?.variationSeed ?? 0,
  );

  const [logoImg, logoWhiteImg, photoImg] = await Promise.all([
    loadImgSafe(brandKit.logo_url),
    loadImgSafe(brandKit.logo_white_url),
    loadImgSafe(stockUrl),
  ]);

  const toPreview = (blob: Blob) =>
    new Promise<string>((resolve) => {
      const reader = new FileReader();
      reader.onloadend = () => resolve(String(reader.result || ''));
      reader.readAsDataURL(blob);
    });

  const resolvedFinish: CreativeFinish = options?.creativeFinish || brief.creative_finish || 'dinamico_comercial';

  if (format === 'carousel_4_5' && Array.isArray(brief.slides) && brief.slides.length > 0) {
    const assets: RenderedCreativeAsset[] = [];
    const total = brief.slides.length;
    const carouselStyles: ConcreteVisualStyle[] = ['cinema_ribbon', 'glass_cards', 'bright_wave', 'editorial_pro'];
    for (let i = 0; i < brief.slides.length; i++) {
      const slide = brief.slides[i];
      const isLast = slide.slide_number === total;
      const slideStyle =
        options?.visualStyle && options.visualStyle !== 'auto'
          ? options.visualStyle
          : carouselStyles[i % carouselStyles.length];
      // Priority per slide: (1) explicit user custom photo, (2) per-slide Pixabay live real photo, (3) curated rotating fallback
      const slideLiveUrl = !options?.customPhotoUrl && slide.photo_url ? String(slide.photo_url).trim() : null;
      const slidePhotoUrl = options?.customPhotoUrl
        ? stockUrl
        : slideLiveUrl ||
          pickCommercialStockPhoto(
            `${brandKit.name || ''} ${options?.topic || slide.headline || ''}`,
            `${brandKit.tagline || ''} ${slide.body || ''}`,
            null,
            (options?.variationSeed ?? 0) + i,
          );
      const slideImg = slidePhotoUrl === stockUrl ? photoImg : (await loadImgSafe(slidePhotoUrl)) || photoImg;
      const blob = await renderStyledFlyer4x5({
        brandKit,
        kicker: slide.kicker || brandKit.name,
        headline: slide.headline,
        subheadline: slide.body,
        bullets: [slide.highlight, ...brief.bullets.slice(0, 2)].filter(Boolean),
        cta: isLast ? brief.cta : 'Deslice para ver más',
        photoImg: slideImg,
        logoImg,
        logoWhiteImg,
        slideBadge: `${slide.slide_number} / ${total}`,
        style: slideStyle,
        creativeFinish: resolvedFinish,
        logoPosition: options?.logoPosition || brief.logo_position,
        logoScale: options?.logoScale ?? brief.logo_scale,
      });
      assets.push({
        fileName: `carrusel_lamina_${slide.slide_number}.jpg`,
        blob,
        previewDataUrl: await toPreview(blob),
        label: `Lámina ${slide.slide_number}/${total}`,
        resolvedPhotoUrl: slidePhotoUrl,
      });
    }
    return assets;
  }

  if (format === 'reel_9_16') {
    const blob = await renderReelCover9x16({
      brandKit,
      kicker: brief.kicker || brandKit.name,
      headline: brief.headline,
      subheadline: brief.subheadline,
      cta: brief.cta,
      photoImg,
      logoImg,
      logoWhiteImg,
      logoPosition: options?.logoPosition || brief.logo_position,
      logoScale: options?.logoScale ?? brief.logo_scale,
    });
    return [
      {
        fileName: 'reel_9_16_portada_hd.jpg',
        blob,
        previewDataUrl: await toPreview(blob),
        label: 'Portada 9:16 HD (1080×1920)',
        resolvedPhotoUrl: stockUrl,
      },
    ];
  }

  const chosenStyle = resolveVisualStyle(options?.visualStyle, stockUrl, options?.variationSeed ?? 0);
  const blob = await renderStyledFlyer4x5({
    brandKit,
    kicker: brief.kicker || brandKit.name,
    headline: brief.headline,
    subheadline: brief.subheadline,
    bullets: brief.bullets,
    cta: brief.cta,
    photoImg,
    logoImg,
    logoWhiteImg,
    style: chosenStyle,
    creativeFinish: resolvedFinish,
    logoPosition: options?.logoPosition || brief.logo_position,
    logoScale: options?.logoScale ?? brief.logo_scale,
  });

  return [
    {
      fileName: `flyer_4_5_${chosenStyle}.jpg`,
      blob,
      previewDataUrl: await toPreview(blob),
      label: 'Flyer 4:5 HD (1080×1350)',
      resolvedPhotoUrl: stockUrl,
    },
  ];
}
