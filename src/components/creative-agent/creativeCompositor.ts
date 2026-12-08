import type {
  CreativeBrandKit,
  CreativeBriefPayload,
  CreativeFormat,
} from '../../services/creativeAgentService';

function hexToRgb(hex: string): [number, number, number] {
  const clean = (hex || '#0176D3').replace('#', '').trim();
  const full = clean.length === 3 ? clean.split('').map((c) => c + c).join('') : clean.padEnd(6, '0');
  const num = parseInt(full.slice(0, 6), 16);
  if (Number.isNaN(num)) return [1, 118, 211];
  return [(num >> 16) & 255, (num >> 8) & 255, num & 255];
}

/**
 * Multi-Style Agency-Grade High-Resolution Visual Compositor (1080×1350 4:5 & 1080×1920 9:16).
 * Ships 4 distinct commercial ad architectures so every brand & campaign looks bespoke (never repetitive):
 *  1. cinema_ribbon  — Full-bleed vibrant portrait + 3D glowing curved brand ribbon + dark cinema bottom + glossy neon CTA
 *  2. bright_wave    — Bright commercial split + clean human portrait + 3D software tablet + frosted glass icon card + curved bottom wave
 *  3. glass_cards    — Vibrant left portrait + 3 stacked frosted-glass vector-icon cards top-right + dark editorial bottom + glowing CTA
 *  4. editorial_pro  — Clean modern corporate split + crisp portrait + vector icon pills + 3D tablet + white CTA bar
 */

export type CreativeVisualStyle = 'auto' | 'cinema_ribbon' | 'bright_wave' | 'glass_cards' | 'editorial_pro';
export type ConcreteVisualStyle = Exclude<CreativeVisualStyle, 'auto'>;

export const CREATIVE_VISUAL_STYLES: Array<{
  id: CreativeVisualStyle;
  label: string;
  desc: string;
}> = [
  { id: 'auto', label: 'Auto (Variado)', desc: 'Rota estilos según foto y tema para que cada arte se vea único' },
  { id: 'cinema_ribbon', label: 'Retrato Cine', desc: 'Foto completa + cinta luminosa 3D + titular potente abajo' },
  { id: 'bright_wave', label: 'Comercial + Ola', desc: 'Foto nítida + tablet 3D + tarjetas de cristal + ola inferior' },
  { id: 'glass_cards', label: 'Tarjetas Cristal', desc: 'Retrato ejecutivo + 3 tarjetas flotantes con íconos + cierre oscuro' },
  { id: 'editorial_pro', label: 'Corporativo', desc: 'Diseño editorial limpio con tablet 3D y barra CTA blanca' },
];

export const CURATED_STOCK_BANK = [
  { id: 'executive',    label: 'Gerente / Oficina',           src: '/creative-stock/executive.jpg',    subjectSide: 'right' as const,  keywords: ['erp', 'crm', 'control', 'indicador', 'dashboard', 'gerente', 'empresa', 'negocio', 'sistema'] },
  { id: 'pos_retail',   label: 'Tienda / Punto de Venta',     src: '/creative-stock/pos_retail.jpg',   subjectSide: 'right' as const,  keywords: ['pos', 'punto de venta', 'caja', 'tienda', 'mostrador', 'cobro', 'filas', 'venta', 'comercio'] },
  { id: 'accounting',   label: 'Contador / DTE / Finanzas',   src: '/creative-stock/accounting.jpg',   subjectSide: 'left' as const,   keywords: ['dte', 'hacienda', 'factura', 'contab', 'contador', 'impuesto', 'iva', 'planilla', 'balance', 'fiscal'] },
  { id: 'warehouse',    label: 'Bodega / Ferretería / Stock', src: '/creative-stock/warehouse.jpg',    subjectSide: 'right' as const,  keywords: ['bodega', 'inventario', 'ferreter', 'compra', 'stock', 'mercader', 'existencia', 'almacen'] },
  { id: 'pharmacy',     label: 'Farmacia / Clínica / Salud',  src: '/creative-stock/pharmacy.jpg',     subjectSide: 'right' as const,  keywords: ['farmacia', 'clinica', 'medic', 'salud', 'lote', 'laboratorio'] },
  { id: 'restaurant',   label: 'Restaurante / Café',          src: '/creative-stock/restaurant.jpg',   subjectSide: 'right' as const,  keywords: ['restaurante', 'cafe', 'café', 'mesa', 'cocina', 'comida', 'bar', 'turno'] },
  { id: 'multibranch',  label: 'Socios / Multisucursal',      src: '/creative-stock/multibranch.jpg',  subjectSide: 'center' as const, keywords: ['sucursal', 'multisucursal', 'tiendas', 'traslado', 'cadena', 'panel', 'iglesia', 'iclesia', 'equipo'] },
  { id: 'sales_team',   label: 'Directora Comercial / Ventas',src: '/creative-stock/sales_team.jpg',   subjectSide: 'left' as const,   keywords: ['comision', 'vendedor', 'cobrar', 'cartera', 'credito', 'cliente', 'abono', 'leads', 'whatsapp'] },
] as const;

export function pickCommercialStockPhoto(topic: string, objective = '', explicitUrl?: string | null): string {
  if (explicitUrl && explicitUrl.trim()) return explicitUrl.trim();
  const hay = `${topic} ${objective}`.toLowerCase();
  let bestSrc: string = CURATED_STOCK_BANK[0].src;
  let bestScore = 0;
  for (let i = 1; i < CURATED_STOCK_BANK.length; i++) {
    const item = CURATED_STOCK_BANK[i];
    const score = item.keywords.reduce((acc, kw) => acc + (hay.includes(kw) ? 1 : 0), 0);
    if (score > bestScore) {
      bestScore = score;
      bestSrc = item.src;
    }
  }
  return bestSrc;
}

export function resolveVisualStyle(
  requested: CreativeVisualStyle | undefined,
  stockUrl: string,
  variationSeed = 0,
): ConcreteVisualStyle {
  if (requested && requested !== 'auto') return requested;
  const stockMeta = CURATED_STOCK_BANK.find((s) => stockUrl.endsWith(s.src));
  // Match natural portrait framing first, then vary cleanly across generations so artworks never feel cloned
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
  focusY = 0.22,
) {
  ctx.save();
  ctx.beginPath();
  ctx.rect(x, y, w, h);
  ctx.clip();
  const scale = Math.max(w / img.width, h / img.height);
  const dw = img.width * scale;
  const dh = img.height * scale;
  const dx = x - (dw - w) * focusX;
  const dy = y - (dh - h) * focusY;
  ctx.drawImage(img, dx, dy, dw, dh);
  ctx.restore();
}

function drawStarSparkle(ctx: CanvasRenderingContext2D, cx: number, cy: number, radius: number, color = '#FFFFFF') {
  ctx.save();
  const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, radius * 1.4);
  g.addColorStop(0, color);
  g.addColorStop(0.35, 'rgba(255,255,255,0.65)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(cx, cy, radius * 1.4, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#FFFFFF';
  for (let angle = 0; angle < 2; angle++) {
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate((angle * Math.PI) / 2);
    ctx.beginPath();
    ctx.moveTo(0, -radius);
    ctx.quadraticCurveTo(radius * 0.14, 0, 0, radius);
    ctx.quadraticCurveTo(-radius * 0.14, 0, 0, -radius);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }
  ctx.restore();
}

type AgencyIconKind = 'store' | 'cart' | 'cube' | 'check_shield' | 'building' | 'document_dte' | 'chart_up';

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

  if (kind === 'store') {
    // Storefront awning + door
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
    // Solid pill badge bottom-right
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
    // check_shield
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
  logoWhiteImg: HTMLImageElement | null,
  x: number,
  y: number,
  mode: 'light_clean' | 'dark_pill' | 'dark_transparent',
) {
  const primary = brandKit.primary_color || '#A71929';
  const secondary = brandKit.secondary_color || '#24070B';
  const cleanName = brandKit.name && brandKit.name.toLowerCase() !== 'general' ? brandKit.name : 'Arias CRM';

  ctx.save();
  if (mode === 'dark_transparent') {
    const chosen = logoWhiteImg || logoImg;
    if (chosen) {
      // Large feathered dark radial halo so white logo pops over bright areas with ZERO box edge
      const halo = ctx.createRadialGradient(x + 130, y + 30, 12, x + 130, y + 30, 230);
      halo.addColorStop(0, 'rgba(0,0,0,0.42)');
      halo.addColorStop(0.55, 'rgba(0,0,0,0.16)');
      halo.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = halo;
      ctx.fillRect(0, 0, 480, 260);

      const ratio = Math.min(280 / chosen.width, 62 / chosen.height);
      const dw = chosen.width * ratio;
      const dh = chosen.height * ratio;
      ctx.drawImage(chosen, x, y, dw, dh);
    } else {
      ctx.font = '900 40px "Plus Jakarta Sans", "Segoe UI", system-ui, sans-serif';
      ctx.shadowColor = 'rgba(0,0,0,0.55)';
      ctx.shadowBlur = 16;
      ctx.fillStyle = '#FFFFFF';
      ctx.fillText(cleanName.toUpperCase(), x, y + 40);
    }
    ctx.restore();
    return;
  }

  if (mode === 'dark_pill') {
    const pillW = 296;
    const pillH = 68;
    drawRoundedRect(ctx, x, y, pillW, pillH, 34);
    ctx.fillStyle = 'rgba(255,255,255,0.95)';
    ctx.shadowColor = 'rgba(0,0,0,0.28)';
    ctx.shadowBlur = 18;
    ctx.fill();
    ctx.shadowBlur = 0;

    if (logoImg) {
      const ratio = Math.min(230 / logoImg.width, 44 / logoImg.height);
      const dw = logoImg.width * ratio;
      const dh = logoImg.height * ratio;
      ctx.drawImage(logoImg, x + (pillW - dw) / 2, y + (pillH - dh) / 2, dw, dh);
    } else {
      ctx.beginPath();
      ctx.arc(x + 36, y + pillH / 2, 18, 0, Math.PI * 2);
      ctx.fillStyle = primary;
      ctx.fill();
      ctx.font = '900 20px "Plus Jakarta Sans", "Segoe UI", system-ui, sans-serif';
      ctx.fillStyle = '#FFFFFF';
      ctx.textAlign = 'center';
      ctx.fillText(cleanName[0].toUpperCase(), x + 36, y + pillH / 2 + 7);
      ctx.textAlign = 'left';

      ctx.font = '900 25px "Plus Jakarta Sans", "Segoe UI", system-ui, sans-serif';
      ctx.fillStyle = secondary;
      ctx.fillText(cleanName.slice(0, 15).toUpperCase(), x + 66, y + pillH / 2 + 9);
    }
    ctx.restore();
    return;
  }

  // Light clean mode: crisp logo + accent rule directly beneath
  if (logoImg) {
    const ratio = Math.min(290 / logoImg.width, 60 / logoImg.height);
    const dw = logoImg.width * ratio;
    const dh = logoImg.height * ratio;
    ctx.drawImage(logoImg, x, y, dw, dh);
    drawRoundedRect(ctx, x, y + dh + 14, 96, 6, 3);
    ctx.fillStyle = primary;
    ctx.fill();
  } else {
    const parts = cleanName.trim().split(/\s+/);
    const first = (parts[0] || 'ARIAS').toUpperCase();
    const rest = parts.slice(1).join(' ').toUpperCase();
    ctx.font = '900 48px "Plus Jakarta Sans", "Segoe UI", system-ui, sans-serif';
    ctx.fillStyle = primary;
    ctx.fillText(first, x, y + 46);
    if (rest) {
      const w1 = ctx.measureText(first).width;
      ctx.fillStyle = secondary;
      ctx.fillText(` ${rest}`, x + w1, y + 46);
    }
    drawRoundedRect(ctx, x, y + 62, 102, 7, 3.5);
    ctx.fillStyle = primary;
    ctx.fill();
  }
  ctx.restore();
}

function drawGlossyPillCta(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  label: string,
  primary: string,
  secondary: string,
  showArrowCircle = true,
) {
  ctx.save();
  // Outer soft glow
  ctx.shadowColor = rgba(primary, 0.72);
  ctx.shadowBlur = 32;
  ctx.shadowOffsetY = 8;
  drawRoundedRect(ctx, x, y, w, h, h / 2);
  const grad = ctx.createLinearGradient(x, y, x, y + h);
  grad.addColorStop(0, lightenHex(primary, 0.18));
  grad.addColorStop(0.55, primary);
  grad.addColorStop(1, secondary);
  ctx.fillStyle = grad;
  ctx.fill();
  ctx.shadowBlur = 0;
  ctx.shadowOffsetY = 0;

  // Crisp luminous border rim
  ctx.strokeStyle = 'rgba(255,255,255,0.68)';
  ctx.lineWidth = 2.6;
  ctx.stroke();

  // Top glossy glass sheen
  ctx.save();
  drawRoundedRect(ctx, x + 6, y + 4, w - 12, h * 0.44, h / 2);
  const sheen = ctx.createLinearGradient(0, y, 0, y + h * 0.48);
  sheen.addColorStop(0, 'rgba(255,255,255,0.34)');
  sheen.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = sheen;
  ctx.fill();
  ctx.restore();

  // Label text
  const cleanLabel = label.trim().slice(0, 28);
  const fontSize = cleanLabel.length > 22 ? 26 : 30;
  ctx.font = `900 ${fontSize}px "Plus Jakarta Sans", "Segoe UI", system-ui, sans-serif`;
  ctx.fillStyle = '#FFFFFF';
  ctx.textAlign = 'center';
  const textCx = showArrowCircle ? x + w / 2 - 22 : x + w / 2;
  ctx.fillText(cleanLabel, textCx, y + h / 2 + fontSize * 0.35, w - (showArrowCircle ? 92 : 44));

  if (showArrowCircle) {
    const acx = x + w - h / 2;
    const acy = y + h / 2;
    ctx.beginPath();
    ctx.arc(acx, acy, h * 0.32, 0, Math.PI * 2);
    ctx.fillStyle = '#FFFFFF';
    ctx.fill();

    ctx.strokeStyle = primary;
    ctx.lineWidth = 3.8;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(acx - 8, acy);
    ctx.lineTo(acx + 8, acy);
    ctx.moveTo(acx + 2, acy - 7);
    ctx.lineTo(acx + 9, acy);
    ctx.lineTo(acx + 2, acy + 7);
    ctx.stroke();
  }
  ctx.restore();
}

function drawCurvedBrandRibbon(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  primary: string,
  secondary: string,
) {
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(width * 0.58, 0);
  ctx.bezierCurveTo(width * 0.74, height * 0.08, width * 0.89, height * 0.16, width, height * 0.24);
  ctx.lineTo(width, 0);
  ctx.closePath();
  const g1 = ctx.createLinearGradient(width * 0.58, 0, width, height * 0.24);
  g1.addColorStop(0, lightenHex(primary, 0.12));
  g1.addColorStop(1, secondary);
  ctx.fillStyle = g1;
  ctx.fill();

  ctx.beginPath();
  ctx.moveTo(width * 0.68, 0);
  ctx.bezierCurveTo(width * 0.80, height * 0.06, width * 0.92, height * 0.12, width, height * 0.17);
  ctx.lineTo(width, 0);
  ctx.closePath();
  ctx.fillStyle = 'rgba(255,255,255,0.16)';
  ctx.fill();
  ctx.restore();
}

/**
 * Vector-sharp 3D Software Tablet Mockup tinted dynamically to the Brand Kit's primary color.
 * Zero real client/supplier PII — purely illustrative SaaS/ERP dashboard UI.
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
  const primary = brandKit.primary_color || '#A71929';
  const brandLabel = (brandKit.name && brandKit.name.toLowerCase() !== 'general' ? brandKit.name : 'Arias').slice(0, 14);
  const hay = `${brandKit.name || ''} ${brandKit.tagline || ''} ${contextHints?.topic || ''} ${(contextHints?.bullets || []).join(' ')}`.toLowerCase();
  const isErpOrCommerce = /erp|pos|inventario|bodega|dte|hacienda|factura|caja|compras|ventas|contab|crm|negocio/.test(hay);
  const isChurch = /iglesia|iclesia|church|ministerio|pastor|comunidad|culto|diezmo|congregac|fe/.test(hay);
  const isHealth = /clinic|medic|doctor|dental|dentist|farmacia|salud|paciente/.test(hay);

  const baseW = 476;
  const baseH = 336;
  const scaleX = w / baseW;
  const scaleY = h / baseH;

  ctx.save();
  ctx.translate(x + w / 2, y + h / 2);
  ctx.rotate((angleDeg * Math.PI) / 180);
  ctx.scale(scaleX, scaleY);
  ctx.translate(-baseW / 2, -baseH / 2);

  // Drop shadow + dark hardware bezel
  ctx.shadowColor = 'rgba(15, 23, 42, 0.36)';
  ctx.shadowBlur = 32;
  ctx.shadowOffsetY = 16;
  drawRoundedRect(ctx, 0, 0, baseW, baseH, 24);
  ctx.fillStyle = '#181C24';
  ctx.fill();
  ctx.shadowBlur = 0;
  ctx.shadowOffsetY = 0;

  const pad = 11;
  const sx = pad;
  const sy = pad;
  const sw = baseW - pad * 2;
  const sh = baseH - pad * 2;
  drawRoundedRect(ctx, sx, sy, sw, sh, 15);
  ctx.fillStyle = '#F8FAFC';
  ctx.fill();

  ctx.save();
  drawRoundedRect(ctx, sx, sy, sw, sh, 15);
  ctx.clip();

  const sideW = Math.round(sw * 0.26);
  ctx.fillStyle = '#1F2430';
  ctx.fillRect(sx, sy, sideW, sh);

  ctx.font = '800 13px "Plus Jakarta Sans", "Segoe UI", system-ui, sans-serif';
  ctx.fillStyle = '#FFFFFF';
  ctx.fillText(brandLabel.toUpperCase(), sx + 12, sy + 26);

  drawRoundedRect(ctx, sx + 8, sy + 40, sideW - 16, 24, 6);
  ctx.fillStyle = primary;
  ctx.fill();
  ctx.font = '700 11px "Plus Jakarta Sans", "Segoe UI", system-ui, sans-serif';
  ctx.fillStyle = '#FFFFFF';
  ctx.fillText('Panel en vivo', sx + 16, sy + 56);

  const menuItems = isChurch
    ? ['Comunidad', 'Miembros', 'Eventos', 'Grupos', 'Ofrendas']
    : isHealth
      ? ['Citas hoy', 'Pacientes', 'Expedientes', 'Recetas', 'Seguimiento']
      : isErpOrCommerce
        ? ['Ventas / POS', 'Inventario', 'Compras', 'Cuentas x Cobrar', 'Reportes']
        : ['Panel Principal', 'Clientes', 'Servicios', 'Agenda', 'Resultados'];
  ctx.fillStyle = '#94A3B8';
  ctx.font = '600 10.5px "Plus Jakarta Sans", "Segoe UI", system-ui, sans-serif';
  menuItems.forEach((lbl, idx) => {
    ctx.fillText(lbl, sx + 16, sy + 84 + idx * 24);
  });

  const mx = sx + sideW + 14;
  const mw = sw - sideW - 28;
  ctx.font = '800 15px "Plus Jakarta Sans", "Segoe UI", system-ui, sans-serif';
  ctx.fillStyle = '#0F172A';
  ctx.fillText(isChurch ? 'Panel Ministerial' : isHealth ? 'Agenda Clínica' : 'Resumen Ejecutivo', mx, sy + 28);

  drawRoundedRect(ctx, mx + mw - 86, sy + 13, 86, 20, 10);
  ctx.fillStyle = '#DCFCE7';
  ctx.fill();
  ctx.font = '800 9.5px "Plus Jakarta Sans", "Segoe UI", system-ui, sans-serif';
  ctx.fillStyle = '#15803D';
  ctx.textAlign = 'center';
  ctx.fillText('En tiempo real', mx + mw - 43, sy + 26);
  ctx.textAlign = 'left';

  const kpiW = (mw - 10) / 2;
  const kpiH = 56;
  const kpis = isChurch
    ? [
        { label: 'Miembros activos', value: '1,240', delta: '+14%', accent: primary },
        { label: 'Asistencia', value: '96.2%', delta: 'En alza', accent: '#059669' },
      ]
    : isHealth
      ? [
          { label: 'Citas confirmadas', value: '98.5%', delta: '+22%', accent: primary },
          { label: 'Satisfacción', value: '4.9 ★', delta: 'Óptimo', accent: '#059669' },
        ]
      : isErpOrCommerce
        ? [
            { label: 'Ventas del día', value: '$12,480', delta: '+18%', accent: primary },
            { label: 'Stock exacto', value: '99.4%', delta: 'Al día', accent: '#059669' },
          ]
        : [
            { label: 'Crecimiento', value: '+34%', delta: 'Mensual', accent: primary },
            { label: 'Cumplimiento', value: '99.2%', delta: 'Al día', accent: '#059669' },
          ];
  kpis.forEach((k, idx) => {
    const kx = mx + idx * (kpiW + 10);
    const ky = sy + 44;
    drawRoundedRect(ctx, kx, ky, kpiW, kpiH, 10);
    ctx.fillStyle = '#FFFFFF';
    ctx.fill();
    ctx.strokeStyle = '#E2E8F0';
    ctx.lineWidth = 1.2;
    ctx.stroke();

    ctx.font = '600 9.5px "Plus Jakarta Sans", "Segoe UI", system-ui, sans-serif';
    ctx.fillStyle = '#64748B';
    ctx.fillText(k.label, kx + 10, ky + 18);

    ctx.font = '900 18px "Plus Jakarta Sans", "Segoe UI", system-ui, sans-serif';
    ctx.fillStyle = '#0F172A';
    ctx.fillText(k.value, kx + 10, ky + 41);

    ctx.font = '800 10px "Plus Jakarta Sans", "Segoe UI", system-ui, sans-serif';
    ctx.fillStyle = k.accent;
    ctx.textAlign = 'right';
    ctx.fillText(k.delta, kx + kpiW - 10, ky + 41);
    ctx.textAlign = 'left';
  });

  const chartY = sy + 112;
  const chartH = sh - 126;
  if (chartH > 48) {
    drawRoundedRect(ctx, mx, chartY, mw, chartH, 10);
    ctx.fillStyle = '#FFFFFF';
    ctx.fill();
    ctx.strokeStyle = '#E2E8F0';
    ctx.lineWidth = 1.2;
    ctx.stroke();

    const bars = [0.42, 0.58, 0.52, 0.71, 0.65, 0.84, 0.96];
    const barGap = 8;
    const barAreaW = mw - 24;
    const barW = (barAreaW - barGap * (bars.length - 1)) / bars.length;
    const maxBarH = chartH - 28;
    bars.forEach((ratio, idx) => {
      const bh = Math.max(10, Math.round(maxBarH * ratio));
      const bx = mx + 12 + idx * (barW + barGap);
      const by = chartY + chartH - 12 - bh;
      drawRoundedRect(ctx, bx, by, barW, bh, 5);
      ctx.fillStyle = idx >= bars.length - 2 ? primary : rgba(primary, 0.34);
      ctx.fill();
    });
  }

  ctx.restore();
  ctx.restore();
}

function drawSlideBadge(ctx: CanvasRenderingContext2D, width: number, slideBadge?: string) {
  if (!slideBadge) return;
  ctx.save();
  drawRoundedRect(ctx, width - 196, 56, 132, 48, 24);
  ctx.fillStyle = 'rgba(15,23,42,0.82)';
  ctx.fill();
  ctx.font = '800 21px "Plus Jakarta Sans", "Segoe UI", system-ui, sans-serif';
  ctx.fillStyle = '#FFFFFF';
  ctx.textAlign = 'center';
  ctx.fillText(slideBadge, width - 130, 87);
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
}

/**
 * STYLE 1 — CINEMA RIBBON (Inspired by Reference Photo 2)
 * Full-bleed vibrant smiling portrait + sweeping glowing 3D brand ribbon + dark cinema lower scrim + highlighted subtext + glossy neon CTA.
 */
function paintCinemaRibbon4x5(ctx: CanvasRenderingContext2D, width: number, height: number, p: FlyerRenderParams) {
  const primary = p.brandKit.primary_color || '#A71929';
  const secondary = p.brandKit.secondary_color || '#24070B';
  const vivid = lightenHex(primary, 0.14);

  ctx.fillStyle = secondary;
  ctx.fillRect(0, 0, width, height);

  // 1. Full-bleed crisp vibrant portrait (ZERO fog over face!)
  if (p.photoImg) {
    drawCoverPhoto(ctx, p.photoImg, 0, 0, width, height, 0.55, 0.18);
  }

  // 2. Signature 3D glowing curved brand ribbon sweeping smoothly across the frame (zero sharp kinks!)
  ctx.save();
  ctx.lineCap = 'round';
  ctx.shadowColor = rgba(primary, 0.58);
  ctx.shadowBlur = 28;
  ctx.beginPath();
  ctx.moveTo(-50, 420);
  ctx.bezierCurveTo(170, 95, 840, 48, width + 60, 420);
  ctx.strokeStyle = rgba(primary, 0.88);
  ctx.lineWidth = 38;
  ctx.stroke();

  // Inner bright specular highlight along upper ribbon edge
  ctx.shadowBlur = 0;
  ctx.strokeStyle = 'rgba(255,255,255,0.42)';
  ctx.lineWidth = 4.5;
  ctx.stroke();

  // Subtle lower-right framing swoosh (exact Reference Photo 2 echo!)
  ctx.beginPath();
  ctx.moveTo(width + 40, 860);
  ctx.quadraticCurveTo(width - 90, 1140, width - 340, height + 30);
  ctx.strokeStyle = rgba(primary, 0.78);
  ctx.lineWidth = 28;
  ctx.stroke();
  ctx.restore();

  // 2 subtle lens-flare sparkles on the curve
  drawStarSparkle(ctx, 240, 210, 26);
  drawStarSparkle(ctx, 940, 280, 28);

  // 3. Rich dark bottom cinema gradient ONLY over lower 48% so face stays 100% crisp & vivid
  const bot = ctx.createLinearGradient(0, height * 0.48, 0, height);
  bot.addColorStop(0, 'rgba(10, 6, 10, 0)');
  bot.addColorStop(0.32, 'rgba(10, 6, 10, 0.62)');
  bot.addColorStop(0.68, 'rgba(10, 6, 10, 0.90)');
  bot.addColorStop(1, 'rgba(8, 4, 8, 0.96)');
  ctx.fillStyle = bot;
  ctx.fillRect(0, height * 0.48, width, height * 0.52);

  // Bottom sweeping brand border curve
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(-20, height - 36);
  ctx.quadraticCurveTo(width * 0.48, height + 24, width + 20, height - 92);
  ctx.lineTo(width + 20, height);
  ctx.lineTo(-20, height);
  ctx.closePath();
  ctx.fillStyle = rgba(primary, 0.72);
  ctx.fill();
  ctx.restore();

  // 4. Crisp top-left official white logo
  drawBrandLockup(ctx, p.brandKit, p.logoImg, p.logoWhiteImg, 58, 52, 'dark_transparent');
  drawSlideBadge(ctx, width, p.slideBadge);

  // 5. Giant bold 2-tone headline over lower-left (exact Photo 2 punch!)
  const headFont = 76;
  ctx.font = `900 ${headFont}px "Plus Jakarta Sans", "Segoe UI", system-ui, sans-serif`;
  const headLines = wrapTextLines(ctx, p.headline, width - 130, 3);
  let hy = 842;
  if (headLines.length === 2) hy = 900;

  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,0.55)';
  ctx.shadowBlur = 18;
  ctx.shadowOffsetY = 5;
  headLines.forEach((line, idx) => {
    const words = line.split(' ');
    if (idx === headLines.length - 1 && words.length >= 2) {
      // Highlight the last 1-2 words in glowing vivid brand primary!
      const splitAt = Math.max(1, words.length - 1);
      const firstPart = `${words.slice(0, splitAt).join(' ')} `;
      const accentPart = words.slice(splitAt).join(' ');
      ctx.fillStyle = '#FFFFFF';
      ctx.fillText(firstPart, 62, hy);
      const w1 = ctx.measureText(firstPart).width;
      ctx.fillStyle = vivid;
      ctx.fillText(accentPart, 62 + w1, hy);
    } else {
      ctx.fillStyle = '#FFFFFF';
      ctx.fillText(line, 62, hy);
    }
    hy += headFont + 8;
  });
  ctx.restore();

  // 6. Bottom-left subheadline with Photo-2 brand highlight backing strip on line 1
  const subYStart = Math.max(hy + 26, 1112);
  ctx.font = '600 30px "Plus Jakarta Sans", "Segoe UI", system-ui, sans-serif';
  const subLines = wrapTextLines(ctx, p.subheadline, 445, 3);
  subLines.forEach((ln, idx) => {
    const ly = subYStart + idx * 42;
    if (idx === 0) {
      const tw = ctx.measureText(ln).width;
      drawRoundedRect(ctx, 56, ly - 30, Math.min(460, tw + 20), 40, 6);
      ctx.fillStyle = rgba(primary, 0.88);
      ctx.fill();
    }
    ctx.fillStyle = '#FFFFFF';
    ctx.fillText(ln, 64, ly);
  });

  // 7. Bottom-right glossy glowing pill CTA button
  drawGlossyPillCta(ctx, 550, Math.max(subYStart - 8, 1118), 472, 102, p.cta, primary, secondary, false);

  // Subtle illustrative note
  ctx.font = '500 17px "Plus Jakarta Sans", "Segoe UI", system-ui, sans-serif';
  ctx.fillStyle = 'rgba(255,255,255,0.62)';
  ctx.textAlign = 'right';
  ctx.fillText('Imagen ilustrativa · Calidad profesional', width - 58, height - 22);
  ctx.textAlign = 'left';
}

/**
 * STYLE 2 — BRIGHT COMMERCIAL + BOTTOM WAVE (Inspired by Reference Photo 3)
 * Crisp smiling portrait on right (ZERO fog on face!) + bright upper-left headline + icon sub-card +
 * 3D software tablet bottom-left + frosted glass vector-icon card bottom-right + curved brand wave & glossy CTA.
 */
function paintBrightWave4x5(ctx: CanvasRenderingContext2D, width: number, height: number, p: FlyerRenderParams) {
  const primary = p.brandKit.primary_color || '#A71929';
  const secondary = p.brandKit.secondary_color || '#24070B';
  const vivid = lightenHex(primary, 0.08);

  // 1. Clean airy warm-white base + crisp portrait positioned cleanly on right
  ctx.fillStyle = '#F7F8FA';
  ctx.fillRect(0, 0, width, height);

  if (p.photoImg) {
    drawCoverPhoto(ctx, p.photoImg, 120, 0, width - 120, height - 110, 0.56, 0.16);

    // Silky full-height left edge melt so the portrait blends seamlessly with ZERO vertical seam below the tablet
    const seamFade = ctx.createLinearGradient(0, 0, 440, 0);
    seamFade.addColorStop(0, '#F7F8FA');
    seamFade.addColorStop(0.32, '#F7F8FA');
    seamFade.addColorStop(0.68, 'rgba(247,248,250,0.48)');
    seamFade.addColorStop(1, 'rgba(247,248,250,0)');
    ctx.fillStyle = seamFade;
    ctx.fillRect(0, 0, 440, height - 110);

    // Upper-left airy veil for crisp headline contrast while leaving face 100% sharp
    const leftVeil = ctx.createLinearGradient(0, 0, width * 0.62, 0);
    leftVeil.addColorStop(0, '#F7F8FA');
    leftVeil.addColorStop(0.56, 'rgba(247,248,250,0.95)');
    leftVeil.addColorStop(0.76, 'rgba(247,248,250,0.42)');
    leftVeil.addColorStop(1, 'rgba(247,248,250,0)');
    ctx.fillStyle = leftVeil;
    ctx.fillRect(0, 0, width * 0.64, height * 0.64);
  }

  // 2. Top-right sweeping brand swoosh
  drawCurvedBrandRibbon(ctx, width, height, primary, secondary);

  // 3. Top-left crisp official logo + brand rule
  drawBrandLockup(ctx, p.brandKit, p.logoImg, p.logoWhiteImg, 56, 48, 'light_clean');
  drawSlideBadge(ctx, width, p.slideBadge);

  // 4. Upper-left bold 2-tone editorial headline (auto-fits so even 52-char headlines NEVER clip with "...")
  let cy = 224;
  const headSize = p.headline.length > 42 ? 52 : p.headline.length > 32 ? 60 : 68;
  ctx.font = `900 ${headSize}px "Plus Jakarta Sans", "Segoe UI", system-ui, sans-serif`;
  const headLines = wrapTextLines(ctx, p.headline, 540, 4);
  headLines.forEach((line, idx) => {
    ctx.fillStyle = idx === headLines.length - 1 && headLines.length > 1 ? primary : '#111827';
    ctx.fillText(line, 56, cy);
    cy += headSize + 6;
  });

  // 5. Middle-left soft white glass sub-card with bespoke vector Storefront icon
  const subCardY = Math.min(505, Math.max(cy + 14, 415));
  ctx.save();
  ctx.shadowColor = 'rgba(15,23,42,0.08)';
  ctx.shadowBlur = 22;
  drawRoundedRect(ctx, 54, subCardY, 490, 142, 26);
  ctx.fillStyle = 'rgba(255,255,255,0.92)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.98)';
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.restore();

  drawAgencyIcon(ctx, 'store', 112, subCardY + 71, 66, primary);
  ctx.font = '700 26px "Plus Jakarta Sans", "Segoe UI", system-ui, sans-serif';
  ctx.fillStyle = '#1E293B';
  const subLines = wrapTextLines(ctx, p.subheadline, 310, 3);
  subLines.forEach((ln, idx) => {
    ctx.fillText(ln, 168, subCardY + 46 + idx * 34);
  });

  // 6. Lower-left angled 3D Software Terminal / Tablet Mockup
  drawSoftwareTabletMockup(ctx, 44, 678, 520, 368, p.brandKit, 1.8, { topic: p.headline, bullets: p.bullets });

  // 7. Lower-right Frosted Glass White Card with 3 Circular Vector-Icon Benefits (exact Photo 3!)
  const cardX = 626;
  const cardY = 696;
  const cardW = 404;
  const cardH = 382;
  ctx.save();
  ctx.shadowColor = 'rgba(15,23,42,0.18)';
  ctx.shadowBlur = 32;
  ctx.shadowOffsetY = 12;
  drawRoundedRect(ctx, cardX, cardY, cardW, cardH, 32);
  ctx.fillStyle = 'rgba(255,255,255,0.93)';
  ctx.fill();
  ctx.shadowBlur = 0;
  ctx.shadowOffsetY = 0;
  ctx.strokeStyle = 'rgba(255,255,255,0.98)';
  ctx.lineWidth = 2.5;
  ctx.stroke();
  ctx.restore();

  const rowIcons: AgencyIconKind[] = ['cart', 'cube', 'check_shield'];
  p.bullets.slice(0, 3).forEach((b, idx) => {
    const ry = cardY + 68 + idx * 118;
    // Soft icon circle
    ctx.save();
    ctx.beginPath();
    ctx.arc(cardX + 66, ry, 38, 0, Math.PI * 2);
    ctx.fillStyle = rgba(primary, 0.10);
    ctx.fill();
    ctx.restore();
    drawAgencyIcon(ctx, rowIcons[idx % rowIcons.length], cardX + 66, ry, 42, primary);

    const bFontSize = b.length > 26 ? 21 : 24;
    ctx.font = `800 ${bFontSize}px "Plus Jakarta Sans", "Segoe UI", system-ui, sans-serif`;
    ctx.fillStyle = '#0F172A';
    const bLines = wrapTextLines(ctx, b, cardW - 144, 3);
    const lineStep = bFontSize + 5;
    const baseTextY = ry - ((bLines.length - 1) * lineStep) / 2 + bFontSize * 0.32;
    bLines.forEach((bl, li) => ctx.fillText(bl, cardX + 122, baseTextY + li * lineStep));
  });

  // 8. Full-width Dramatic Sweeping Curved Brand Wave across the bottom (exact Photo 3!)
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(0, height - 155);
  ctx.bezierCurveTo(width * 0.34, height - 102, width * 0.68, height - 210, width, height - 255);
  ctx.lineTo(width, height);
  ctx.lineTo(0, height);
  ctx.closePath();
  const waveGrad = ctx.createLinearGradient(0, height - 255, width, height);
  waveGrad.addColorStop(0, primary);
  waveGrad.addColorStop(0.55, vivid);
  waveGrad.addColorStop(1, secondary);
  ctx.fillStyle = waveGrad;
  ctx.fill();

  // Secondary darker depth ribbon at bottom-right
  ctx.beginPath();
  ctx.moveTo(width * 0.18, height);
  ctx.bezierCurveTo(width * 0.56, height - 86, width * 0.80, height - 142, width, height - 178);
  ctx.lineTo(width, height);
  ctx.closePath();
  ctx.fillStyle = rgba(secondary, 0.55);
  ctx.fill();
  ctx.restore();

  // 9. Centered Glossy Glowing Pill CTA Button with Circular Arrow (exact Photo 3!)
  drawGlossyPillCta(ctx, 250, height - 138, 580, 92, p.cta, primary, secondary, true);

  ctx.font = '600 16px "Plus Jakarta Sans", "Segoe UI", system-ui, sans-serif';
  ctx.fillStyle = 'rgba(255,255,255,0.75)';
  ctx.textAlign = 'center';
  ctx.fillText('Imagen ilustrativa · Calidad profesional', width / 2, height - 18);
  ctx.textAlign = 'left';
}

/**
 * STYLE 3 — EXECUTIVE GLASS CARDS (Inspired by Reference Photo 4)
 * Vibrant smiling portrait on LEFT + glowing arched brand ribbon + 3 stacked frosted-glass vector-icon cards on TOP-RIGHT +
 * rich dark bottom vignette + giant 2-tone bold headline + vertical brand bar + wide glowing pill CTA.
 */
function paintGlassCards4x5(ctx: CanvasRenderingContext2D, width: number, height: number, p: FlyerRenderParams) {
  const primary = p.brandKit.primary_color || '#A71929';
  const secondary = p.brandKit.secondary_color || '#24070B';
  const vivid = lightenHex(primary, 0.16);

  ctx.fillStyle = secondary;
  ctx.fillRect(0, 0, width, height);

  // 1. Full-bleed vibrant portrait positioned cleanly on left (ZERO fog over face!)
  if (p.photoImg) {
    drawCoverPhoto(ctx, p.photoImg, 0, 0, width, height, 0.34, 0.18);
  }

  // 2. Sweeping 3D arched brand ribbon curving gracefully behind top-right cards
  ctx.save();
  ctx.lineCap = 'round';
  ctx.shadowColor = rgba(primary, 0.55);
  ctx.shadowBlur = 26;
  ctx.beginPath();
  ctx.moveTo(-40, 440);
  ctx.bezierCurveTo(180, 60, 880, -10, 1090, 420);
  ctx.strokeStyle = rgba(primary, 0.88);
  ctx.lineWidth = 44;
  ctx.stroke();
  ctx.shadowBlur = 0;
  ctx.strokeStyle = 'rgba(255,255,255,0.32)';
  ctx.lineWidth = 5;
  ctx.stroke();
  ctx.restore();

  // 3. Rich dark bottom vignette for razor-sharp headline contrast
  const bot = ctx.createLinearGradient(0, height * 0.48, 0, height);
  bot.addColorStop(0, 'rgba(12, 8, 12, 0)');
  bot.addColorStop(0.34, 'rgba(12, 8, 12, 0.68)');
  bot.addColorStop(0.68, 'rgba(10, 6, 10, 0.92)');
  bot.addColorStop(1, 'rgba(8, 4, 8, 0.97)');
  ctx.fillStyle = bot;
  ctx.fillRect(0, height * 0.48, width, height * 0.52);

  // 4. Sleek compact official brand pill top-left
  drawBrandLockup(ctx, p.brandKit, p.logoImg, p.logoWhiteImg, 48, 44, 'dark_pill');
  drawSlideBadge(ctx, width, p.slideBadge);

  // 5. 3 Stacked Frosted-Glass Floating Cards on TOP-RIGHT with Custom Vector Icons (exact Photo 4!)
  const cardIcons: AgencyIconKind[] = ['building', 'document_dte', 'chart_up'];
  const cX = 592;
  const cW = 442;
  const cH = 146;
  const cStartY = 178;

  p.bullets.slice(0, 3).forEach((b, idx) => {
    const cy = cStartY + idx * (cH + 22);
    ctx.save();
    ctx.shadowColor = 'rgba(10, 14, 24, 0.28)';
    ctx.shadowBlur = 28;
    ctx.shadowOffsetY = 10;
    drawRoundedRect(ctx, cX, cy, cW, cH, 30);
    ctx.fillStyle = 'rgba(255,255,255,0.91)';
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.shadowOffsetY = 0;
    ctx.strokeStyle = 'rgba(255,255,255,0.98)';
    ctx.lineWidth = 2.6;
    ctx.stroke();
    ctx.restore();

    // Crisp brand-colored vector icon on left of card
    const docBadge = /dte|factura|hacienda/i.test(b) ? 'DTE' : 'PRO';
    drawAgencyIcon(ctx, cardIcons[idx % cardIcons.length], cX + 66, cy + cH / 2, 62, primary, docBadge);

    // 2-3 lines bold text with middle/last line highlighted in brand primary!
    ctx.font = '800 27px "Plus Jakarta Sans", "Segoe UI", system-ui, sans-serif';
    const bLines = wrapTextLines(ctx, b, cW - 144, 3);
    const totalH = bLines.length * 33;
    const textTop = cy + (cH - totalH) / 2 + 24;
    bLines.forEach((bl, li) => {
      ctx.fillStyle = li === 1 || (bLines.length === 1 && li === 0) ? primary : '#0F172A';
      ctx.fillText(bl, cX + 124, textTop + li * 33);
    });
  });

  // 6. Lower-left Giant Bold White + Vivid Primary Headline (exact Photo 4!)
  const headSize = 68;
  ctx.font = `900 ${headSize}px "Plus Jakarta Sans", "Segoe UI", system-ui, sans-serif`;
  const headLines = wrapTextLines(ctx, p.headline, width - 130, 3);
  let hy = headLines.length <= 2 ? 894 : 832;

  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,0.52)';
  ctx.shadowBlur = 16;
  headLines.forEach((line, idx) => {
    ctx.fillStyle = idx === headLines.length - 1 && headLines.length > 1 ? vivid : '#FFFFFF';
    ctx.fillText(line, 66, hy);
    hy += headSize + 8;
  });
  ctx.restore();

  // 7. Signature Vertical Brand Accent Bar + Crisp 2-line White Subheadline (exact Photo 4!)
  const subY = Math.max(hy + 18, 1068);
  ctx.font = '500 30px "Plus Jakarta Sans", "Segoe UI", system-ui, sans-serif';
  const subLines = wrapTextLines(ctx, p.subheadline, width - 170, 2);
  const barH = Math.max(46, subLines.length * 38);
  drawRoundedRect(ctx, 68, subY - 26, 6, barH, 3);
  ctx.fillStyle = primary;
  ctx.fill();

  ctx.fillStyle = 'rgba(255,255,255,0.92)';
  subLines.forEach((ln, idx) => {
    ctx.fillText(ln, 94, subY + idx * 38);
  });

  // 8. Centered Wide Glossy Glowing CTA Pill Button
  drawGlossyPillCta(ctx, 210, height - 150, 660, 92, p.cta.toUpperCase(), primary, secondary, false);

  ctx.font = '500 16px "Plus Jakarta Sans", "Segoe UI", system-ui, sans-serif';
  ctx.fillStyle = 'rgba(255,255,255,0.62)';
  ctx.textAlign = 'center';
  ctx.fillText('Imagen ilustrativa · Calidad profesional', width / 2, height - 24);
  ctx.textAlign = 'left';
}

/**
 * STYLE 4 — EDITORIAL PRO (Upgraded Corporate Clean + Crisp Portrait + 3D Tablet)
 */
function paintEditorialPro4x5(ctx: CanvasRenderingContext2D, width: number, height: number, p: FlyerRenderParams) {
  const primary = p.brandKit.primary_color || '#A71929';
  const secondary = p.brandKit.secondary_color || '#24070B';
  const cleanName = p.brandKit.name && p.brandKit.name.toLowerCase() !== 'general' ? p.brandKit.name : 'Arias CRM';

  ctx.fillStyle = '#FAF8F8';
  ctx.fillRect(0, 0, width, height);

  if (p.photoImg) {
    drawCoverPhoto(ctx, p.photoImg, 320, 0, width - 320, height - 150, 0.52, 0.16);
    const fade = ctx.createLinearGradient(0, 0, width, 0);
    fade.addColorStop(0, '#FAF8F8');
    fade.addColorStop(0.36, '#FAF8F8');
    fade.addColorStop(0.52, 'rgba(250,248,248,0.48)');
    fade.addColorStop(0.68, 'rgba(250,248,248,0)');
    fade.addColorStop(1, 'rgba(250,248,248,0)');
    ctx.fillStyle = fade;
    ctx.fillRect(0, 0, width, height - 150);

    const botFade = ctx.createLinearGradient(0, height - 420, 0, height - 150);
    botFade.addColorStop(0, 'rgba(250,248,248,0)');
    botFade.addColorStop(1, 'rgba(250,248,248,0.88)');
    ctx.fillStyle = botFade;
    ctx.fillRect(0, height - 420, width, 270);
  }

  drawCurvedBrandRibbon(ctx, width, height, primary, secondary);
  drawBrandLockup(ctx, p.brandKit, p.logoImg, p.logoWhiteImg, 62, 54, 'light_clean');
  drawSlideBadge(ctx, width, p.slideBadge);

  let cursorY = 192;
  ctx.font = '800 20px "Plus Jakarta Sans", "Segoe UI", system-ui, sans-serif';
  ctx.fillStyle = primary;
  ctx.fillText(p.kicker.toUpperCase().slice(0, 44), 62, cursorY, 540);

  cursorY += 68;
  // Auto-fit headline size so even rich 52-char headlines NEVER clip or emit "..."
  const headSize = p.headline.length > 44 ? 50 : p.headline.length > 34 ? 58 : 66;
  ctx.font = `900 ${headSize}px "Plus Jakarta Sans", "Segoe UI", system-ui, sans-serif`;
  const headLines = wrapTextLines(ctx, p.headline, 540, 4);
  headLines.forEach((line, idx) => {
    ctx.fillStyle = idx === headLines.length - 1 && headLines.length > 1 ? primary : secondary;
    ctx.fillText(line, 62, cursorY);
    cursorY += headSize + 9;
  });

  cursorY += 10;
  ctx.font = '500 27px "Plus Jakarta Sans", "Segoe UI", system-ui, sans-serif';
  ctx.fillStyle = '#334155';
  const subLines = wrapTextLines(ctx, p.subheadline, 500, 3);
  for (const line of subLines) {
    ctx.fillText(line, 62, cursorY);
    cursorY += 36;
  }

  const pillTop = Math.min(820, Math.max(cursorY + 34, 700));
  const icons: AgencyIconKind[] = ['cart', 'cube', 'check_shield'];
  p.bullets.slice(0, 3).forEach((b, idx) => {
    const py = pillTop + idx * 92;
    ctx.save();
    ctx.shadowColor = 'rgba(15,23,42,0.12)';
    ctx.shadowBlur = 18;
    ctx.shadowOffsetY = 6;
    drawRoundedRect(ctx, 62, py, 468, 76, 20);
    ctx.fillStyle = 'rgba(255,255,255,0.95)';
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.shadowOffsetY = 0;
    ctx.strokeStyle = 'rgba(15,23,42,0.08)';
    ctx.lineWidth = 1.6;
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(100, py + 38, 22, 0, Math.PI * 2);
    ctx.fillStyle = rgba(primary, 0.12);
    ctx.fill();
    drawAgencyIcon(ctx, icons[idx % icons.length], 100, py + 38, 26, primary);

    const txt = b.trim().slice(0, 44);
    ctx.font = `700 ${txt.length > 32 ? 19 : txt.length > 26 ? 21 : 23}px "Plus Jakarta Sans", "Segoe UI", system-ui, sans-serif`;
    ctx.fillStyle = '#0F172A';
    ctx.fillText(txt, 134, py + 46, 384);
    ctx.restore();
  });

  drawSoftwareTabletMockup(ctx, 558, pillTop + 10, 474, 334, p.brandKit, -2.0, { topic: p.headline, bullets: p.bullets });

  const footerY = height - 152;
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, footerY, width, 152);
  ctx.fillStyle = '#E2E8F0';
  ctx.fillRect(0, footerY, width, 2);

  drawGlossyPillCta(ctx, 62, footerY + 34, 480, 82, p.cta.toUpperCase(), primary, secondary, true);

  ctx.textAlign = 'right';
  ctx.font = '800 28px "Plus Jakarta Sans", "Segoe UI", system-ui, sans-serif';
  ctx.fillStyle = secondary;
  ctx.fillText(`Escriba «${cleanName.split(' ').pop()?.toUpperCase() || 'DEMO'}»`, width - 62, footerY + 72);
  ctx.font = '500 18px "Plus Jakarta Sans", "Segoe UI", system-ui, sans-serif';
  ctx.fillStyle = '#64748B';
  ctx.fillText('Imagen ilustrativa · Calidad profesional', width - 62, footerY + 106);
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

async function renderReelCover9x16(params: {
  brandKit: CreativeBrandKit;
  kicker: string;
  headline: string;
  subheadline: string;
  cta: string;
  photoImg: HTMLImageElement | null;
  logoImg: HTMLImageElement | null;
  logoWhiteImg: HTMLImageElement | null;
}): Promise<Blob> {
  const { brandKit, kicker, headline, subheadline, cta, photoImg, logoImg, logoWhiteImg } = params;
  const width = 1080;
  const height = 1920;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D unavailable');

  const primary = brandKit.primary_color || '#A71929';
  const secondary = brandKit.secondary_color || '#24070B';

  ctx.fillStyle = secondary;
  ctx.fillRect(0, 0, width, height);
  if (photoImg) {
    drawCoverPhoto(ctx, photoImg, 0, 0, width, height, 0.5, 0.22);
  }
  const vig = ctx.createLinearGradient(0, 0, 0, height);
  vig.addColorStop(0, 'rgba(12, 10, 14, 0.56)');
  vig.addColorStop(0.20, 'rgba(12, 10, 14, 0.04)');
  vig.addColorStop(0.56, 'rgba(12, 10, 14, 0.08)');
  vig.addColorStop(0.76, 'rgba(12, 6, 10, 0.78)');
  vig.addColorStop(1, 'rgba(10, 4, 8, 0.96)');
  ctx.fillStyle = vig;
  ctx.fillRect(0, 0, width, height);

  // Clean Agency GlassCards 9:16 Cover — ZERO tablet covering the person's face!
  drawBrandLockup(ctx, brandKit, logoImg, logoWhiteImg, 68, 92, 'dark_pill');

  // Lower-third kicker pill + bold 2-tone agency headline + subheadline + glowing pill CTA (FB/IG safe zone)
  const kickerTxt = kicker.toUpperCase().slice(0, 36);
  ctx.font = '800 22px "Plus Jakarta Sans", "Segoe UI", system-ui, sans-serif';
  const kickerPillW = Math.min(width - 136, Math.max(200, ctx.measureText(kickerTxt).width + 52));
  drawRoundedRect(ctx, 68, 1045, kickerPillW, 46, 23);
  ctx.fillStyle = primary;
  ctx.fill();
  ctx.fillStyle = '#FFFFFF';
  ctx.fillText(kickerTxt, 94, 1075);

  const headSize = headline.length > 42 ? 68 : 78;
  ctx.font = `900 ${headSize}px "Plus Jakarta Sans", "Segoe UI", system-ui, sans-serif`;
  const lines = wrapTextLines(ctx, headline, width - 136, 3);
  let y = 1172;
  const lineH = Math.round(headSize * 1.12);
  lines.forEach((ln, idx) => {
    const isAccent = idx === lines.length - 1 && lines.length > 1;
    if (isAccent) {
      const tw = ctx.measureText(ln).width;
      drawRoundedRect(ctx, 56, y - Math.round(headSize * 0.88), Math.min(width - 112, tw + 34), Math.round(headSize * 1.12), 18);
      ctx.fillStyle = rgba(primary, 0.92);
      ctx.fill();
    }
    ctx.fillStyle = '#FFFFFF';
    ctx.shadowColor = 'rgba(0,0,0,0.58)';
    ctx.shadowBlur = 18;
    ctx.fillText(ln, isAccent ? 72 : 68, y);
    ctx.shadowBlur = 0;
    y += lineH;
  });

  ctx.font = '600 32px "Plus Jakarta Sans", "Segoe UI", system-ui, sans-serif';
  ctx.fillStyle = 'rgba(241, 245, 249, 0.94)';
  const subLines = wrapTextLines(ctx, subheadline, width - 140, 2);
  const subStartY = Math.min(1485, Math.max(y + 18, 1410));
  subLines.forEach((ln, i) => ctx.fillText(ln, 68, subStartY + i * 42));

  drawGlossyPillCta(ctx, 96, 1595, width - 192, 108, cta.toUpperCase(), primary, secondary, true);

  ctx.font = '600 22px "Plus Jakarta Sans", "Segoe UI", system-ui, sans-serif';
  ctx.fillStyle = 'rgba(203, 213, 225, 0.78)';
  ctx.textAlign = 'center';
  ctx.fillText('Portada 9:16 HD · Imagen ilustrativa', width / 2, 1785);
  ctx.textAlign = 'left';

  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (b) => (b ? resolve(b) : reject(new Error('No se pudo exportar Portada 9:16'))),
      'image/jpeg',
      0.93,
    );
  });
}

export interface RenderedCreativeAsset {
  fileName: string;
  blob: Blob;
  previewDataUrl: string;
  label: string;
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
    variationSeed?: number;
  },
): Promise<RenderedCreativeAsset[]> {
  const stockUrl = pickCommercialStockPhoto(
    options?.topic || brief.headline,
    options?.objective || brief.subheadline,
    options?.customPhotoUrl || brief.background_image_url,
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

  if (format === 'carousel_4_5' && Array.isArray(brief.slides) && brief.slides.length > 0) {
    const assets: RenderedCreativeAsset[] = [];
    const total = brief.slides.length;
    // Give each carousel slide its own complementary agency style so the deck looks handcrafted!
    const carouselStyles: ConcreteVisualStyle[] = ['cinema_ribbon', 'glass_cards', 'bright_wave', 'editorial_pro'];
    for (let i = 0; i < brief.slides.length; i++) {
      const slide = brief.slides[i];
      const isLast = slide.slide_number === total;
      const slideStyle =
        options?.visualStyle && options.visualStyle !== 'auto'
          ? options.visualStyle
          : carouselStyles[i % carouselStyles.length];
      const blob = await renderStyledFlyer4x5({
        brandKit,
        kicker: slide.kicker || brandKit.name,
        headline: slide.headline,
        subheadline: slide.body,
        bullets: [slide.highlight, ...brief.bullets.slice(0, 2)].filter(Boolean),
        cta: isLast ? brief.cta : 'Deslice para ver más',
        photoImg,
        logoImg,
        logoWhiteImg,
        slideBadge: `${slide.slide_number} / ${total}`,
        style: slideStyle,
      });
      assets.push({
        fileName: `carrusel_lamina_${slide.slide_number}.jpg`,
        blob,
        previewDataUrl: await toPreview(blob),
        label: `Lámina ${slide.slide_number}/${total}`,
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
    });
    return [
      {
        fileName: 'reel_9_16_portada_hd.jpg',
        blob,
        previewDataUrl: await toPreview(blob),
        label: 'Portada 9:16 HD (1080×1920)',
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
  });

  return [
    {
      fileName: `flyer_4_5_${chosenStyle}.jpg`,
      blob,
      previewDataUrl: await toPreview(blob),
      label: 'Flyer 4:5 HD (1080×1350)',
    },
  ];
}
