import type {
  CreativeBrandKit,
  CreativeBriefPayload,
  CreativeFormat,
} from '../../services/creativeAgentService';

/**
 * Agency-Grade High-Resolution Vector + Photography Compositor (1080×1350 4:5 & 1080×1920 9:16).
 * Mirrors the exact editorial architecture of the winning ARIAS ERP Remotion Flyers & Reel Covers:
 *  - Real curated HD commercial photography (zero-CORS same-origin bank + optional AI/uploaded photo)
 *  - Asymmetric light-to-photo editorial scrim + 2-tone bold typography (zero text overflow)
 *  - Signature curved brand ribbon swoosh
 *  - Vector-sharp 3D software tablet mockup dynamically tinted to the active Brand Kit (zero real PII)
 *  - Glassmorphic benefit pills + bold CTA footer bar
 */

export const CURATED_STOCK_BANK = [
  { id: 'executive',    label: 'Gerente / ERP / Dashboard',  src: '/creative-stock/executive.jpg',    keywords: ['erp', 'crm', 'control', 'indicador', 'dashboard', 'gerente', 'empresa', 'negocio', 'sistema'] },
  { id: 'pos_retail',   label: 'Punto de Venta / Comercio',  src: '/creative-stock/pos_retail.jpg',   keywords: ['pos', 'punto de venta', 'caja', 'tienda', 'mostrador', 'cobro', 'filas', 'venta'] },
  { id: 'warehouse',    label: 'Bodega / Ferretería / Stock',src: '/creative-stock/warehouse.jpg',    keywords: ['bodega', 'inventario', 'ferreter', 'compra', 'stock', 'mercader', 'existencia', 'almacen'] },
  { id: 'accounting',   label: 'Facturación DTE / Finanzas', src: '/creative-stock/accounting.jpg',   keywords: ['dte', 'hacienda', 'factura', 'contab', 'impuesto', 'iva', 'planilla', 'balance', 'fiscal'] },
  { id: 'pharmacy',     label: 'Farmacia / Clínica / Salud', src: '/creative-stock/pharmacy.jpg',     keywords: ['farmacia', 'clinica', 'medic', 'salud', 'lote', 'laboratorio'] },
  { id: 'restaurant',   label: 'Restaurante / Café / POS',   src: '/creative-stock/restaurant.jpg',   keywords: ['restaurante', 'cafe', 'café', 'mesa', 'cocina', 'comida', 'bar', 'turno'] },
  { id: 'multibranch',  label: 'Multisucursal / Expansión',  src: '/creative-stock/multibranch.jpg',  keywords: ['sucursal', 'multisucursal', 'tiendas', 'traslado', 'cadena', 'panel'] },
  { id: 'sales_team',   label: 'Equipo de Ventas / Cobros',  src: '/creative-stock/sales_team.jpg',   keywords: ['comision', 'vendedor', 'cobrar', 'cartera', 'credito', 'equipo', 'cliente', 'abono'] },
] as const;

export function pickCommercialStockPhoto(topic: string, objective = '', explicitUrl?: string | null): string {
  if (explicitUrl && explicitUrl.trim()) return explicitUrl.trim();
  const hay = `${topic} ${objective}`.toLowerCase();
  // Match specific industry verticals first so generic words like "control" never shadow bodega/farmacia/restaurante/DTE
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
      // We are on the final allowed line and adding `word` would overflow: append ellipsis cleanly and stop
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
  focusY = 0.25,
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

function drawBrandLockup(
  ctx: CanvasRenderingContext2D,
  brandKit: CreativeBrandKit,
  logoImg: HTMLImageElement | null,
  x: number,
  y: number,
  darkBg: boolean,
) {
  const primary = brandKit.primary_color || '#A71929';
  const secondary = brandKit.secondary_color || '#24070B';
  const cleanName = brandKit.name && brandKit.name.toLowerCase() !== 'general' ? brandKit.name : 'Arias CRM';

  ctx.save();
  if (darkBg) {
    drawRoundedRect(ctx, x, y, 330, 74, 37);
    ctx.fillStyle = 'rgba(255,255,255,0.95)';
    ctx.shadowColor = 'rgba(0,0,0,0.28)';
    ctx.shadowBlur = 18;
    ctx.fill();
    ctx.shadowBlur = 0;

    if (logoImg) {
      const ratio = Math.min(260 / logoImg.width, 46 / logoImg.height);
      const dw = logoImg.width * ratio;
      const dh = logoImg.height * ratio;
      ctx.drawImage(logoImg, x + (330 - dw) / 2, y + (74 - dh) / 2, dw, dh);
    } else {
      ctx.beginPath();
      ctx.arc(x + 40, y + 37, 20, 0, Math.PI * 2);
      ctx.fillStyle = primary;
      ctx.fill();
      ctx.font = '900 22px "Plus Jakarta Sans", "Segoe UI", system-ui, sans-serif';
      ctx.fillStyle = '#FFFFFF';
      ctx.textAlign = 'center';
      ctx.fillText(cleanName[0].toUpperCase(), x + 40, y + 45);
      ctx.textAlign = 'left';

      ctx.font = '900 28px "Plus Jakarta Sans", "Segoe UI", system-ui, sans-serif';
      ctx.fillStyle = secondary;
      ctx.fillText(cleanName.slice(0, 16).toUpperCase(), x + 74, y + 47);
    }
    ctx.restore();
    return;
  }

  // Light editorial mode: crisp floating logo + crimson accent rule
  if (logoImg) {
    const ratio = Math.min(290 / logoImg.width, 58 / logoImg.height);
    const dw = logoImg.width * ratio;
    const dh = logoImg.height * ratio;
    ctx.drawImage(logoImg, x, y, dw, dh);
    // Accent rule directly beneath logo
    drawRoundedRect(ctx, x, y + dh + 14, 96, 6, 3);
    ctx.fillStyle = primary;
    ctx.fill();
  } else {
    const parts = cleanName.trim().split(/\s+/);
    const first = (parts[0] || 'ARIAS').toUpperCase();
    const rest = parts.slice(1).join(' ').toUpperCase();
    ctx.font = '900 44px "Plus Jakarta Sans", "Segoe UI", system-ui, sans-serif';
    ctx.fillStyle = primary;
    ctx.fillText(first, x, y + 42);
    if (rest) {
      const w1 = ctx.measureText(first).width;
      ctx.fillStyle = secondary;
      ctx.fillText(` ${rest}`, x + w1, y + 42);
    }
    drawRoundedRect(ctx, x, y + 58, 96, 6, 3);
    ctx.fillStyle = primary;
    ctx.fill();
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
  // Outer deeper swoosh
  ctx.beginPath();
  ctx.moveTo(width * 0.56, 0);
  ctx.bezierCurveTo(width * 0.72, height * 0.08, width * 0.88, height * 0.16, width, height * 0.24);
  ctx.lineTo(width, 0);
  ctx.closePath();
  const g1 = ctx.createLinearGradient(width * 0.56, 0, width, height * 0.24);
  g1.addColorStop(0, primary);
  g1.addColorStop(1, secondary);
  ctx.fillStyle = g1;
  ctx.fill();

  // Inner vivid highlight ribbon strip
  ctx.beginPath();
  ctx.moveTo(width * 0.66, 0);
  ctx.bezierCurveTo(width * 0.78, height * 0.06, width * 0.91, height * 0.12, width, height * 0.17);
  ctx.lineTo(width, 0);
  ctx.closePath();
  ctx.fillStyle = 'rgba(255,255,255,0.14)';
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
) {
  const primary = brandKit.primary_color || '#A71929';
  const brandLabel = (brandKit.name && brandKit.name.toLowerCase() !== 'general' ? brandKit.name : 'Arias').slice(0, 14);

  // Render in logical 476×336 coordinates scaled cleanly to (w, h) so typography & charts stay crisp at any size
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
  ctx.shadowColor = 'rgba(15, 23, 42, 0.34)';
  ctx.shadowBlur = 32;
  ctx.shadowOffsetY = 16;
  drawRoundedRect(ctx, 0, 0, baseW, baseH, 24);
  ctx.fillStyle = '#181C24';
  ctx.fill();
  ctx.shadowBlur = 0;
  ctx.shadowOffsetY = 0;

  // Inner white screen
  const pad = 11;
  const sx = pad;
  const sy = pad;
  const sw = baseW - pad * 2;
  const sh = baseH - pad * 2;
  drawRoundedRect(ctx, sx, sy, sw, sh, 15);
  ctx.fillStyle = '#F8FAFC';
  ctx.fill();

  // Clip inner screen
  ctx.save();
  drawRoundedRect(ctx, sx, sy, sw, sh, 15);
  ctx.clip();

  // Dark sidebar inside tablet
  const sideW = Math.round(sw * 0.26);
  ctx.fillStyle = '#1F2430';
  ctx.fillRect(sx, sy, sideW, sh);

  // Sidebar title
  ctx.font = '800 13px "Plus Jakarta Sans", "Segoe UI", system-ui, sans-serif';
  ctx.fillStyle = '#FFFFFF';
  ctx.fillText(brandLabel.toUpperCase(), sx + 12, sy + 26);

  // Active menu pill in brand primary color
  drawRoundedRect(ctx, sx + 8, sy + 40, sideW - 16, 24, 6);
  ctx.fillStyle = primary;
  ctx.fill();
  ctx.font = '700 11px "Plus Jakarta Sans", "Segoe UI", system-ui, sans-serif';
  ctx.fillStyle = '#FFFFFF';
  ctx.fillText('Panel en vivo', sx + 16, sy + 56);

  const menuItems = ['Ventas / POS', 'Inventario', 'Compras', 'Cuentas x Cobrar', 'Reportes'];
  ctx.fillStyle = '#94A3B8';
  ctx.font = '600 10.5px "Plus Jakarta Sans", "Segoe UI", system-ui, sans-serif';
  menuItems.forEach((lbl, idx) => {
    ctx.fillText(lbl, sx + 16, sy + 84 + idx * 24);
  });

  // Main dashboard area
  const mx = sx + sideW + 14;
  const mw = sw - sideW - 28;
  ctx.font = '800 15px "Plus Jakarta Sans", "Segoe UI", system-ui, sans-serif';
  ctx.fillStyle = '#0F172A';
  ctx.fillText('Resumen Ejecutivo', mx, sy + 28);

  // Status green badge top-right
  drawRoundedRect(ctx, mx + mw - 86, sy + 13, 86, 20, 10);
  ctx.fillStyle = '#DCFCE7';
  ctx.fill();
  ctx.font = '800 9.5px "Plus Jakarta Sans", "Segoe UI", system-ui, sans-serif';
  ctx.fillStyle = '#15803D';
  ctx.textAlign = 'center';
  ctx.fillText('En tiempo real', mx + mw - 43, sy + 26);
  ctx.textAlign = 'left';

  // 2 KPI Cards
  const kpiW = (mw - 10) / 2;
  const kpiH = 56;
  const kpis = [
    { label: 'Ventas del día', value: '$12,480', delta: '+18%', accent: primary },
    { label: 'Stock exacto', value: '99.4%', delta: 'Al día', accent: '#059669' },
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

  // Mini Bar Chart panel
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
      ctx.fillStyle = idx >= bars.length - 2 ? primary : `${primary}55`;
      ctx.fill();
    });
  }

  ctx.restore();
  ctx.restore();
}

function drawGlassBenefitPill(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  text: string,
  primary: string,
  darkBg = false,
) {
  ctx.save();
  ctx.shadowColor = darkBg ? 'rgba(0,0,0,0.3)' : 'rgba(15,23,42,0.12)';
  ctx.shadowBlur = 18;
  ctx.shadowOffsetY = 6;
  drawRoundedRect(ctx, x, y, w, h, 20);
  ctx.fillStyle = darkBg ? 'rgba(255,255,255,0.12)' : 'rgba(255,255,255,0.94)';
  ctx.fill();
  ctx.shadowBlur = 0;
  ctx.shadowOffsetY = 0;
  ctx.strokeStyle = darkBg ? 'rgba(255,255,255,0.22)' : 'rgba(15,23,42,0.08)';
  ctx.lineWidth = 1.8;
  ctx.stroke();

  // Check badge
  const cx = x + 36;
  const cy = y + h / 2;
  ctx.beginPath();
  ctx.arc(cx, cy, 18, 0, Math.PI * 2);
  ctx.fillStyle = darkBg ? primary : `${primary}1A`;
  ctx.fill();

  ctx.strokeStyle = darkBg ? '#FFFFFF' : primary;
  ctx.lineWidth = 3.5;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.beginPath();
  ctx.moveTo(cx - 7, cy);
  ctx.lineTo(cx - 2, cy + 5);
  ctx.lineTo(cx + 8, cy - 6);
  ctx.stroke();

  const pillText = text.trim().slice(0, 34);
  const pillFontSize = pillText.length > 26 ? 21 : 23;
  ctx.font = `700 ${pillFontSize}px "Plus Jakarta Sans", "Segoe UI", system-ui, sans-serif`;
  ctx.fillStyle = darkBg ? '#FFFFFF' : '#0F172A';
  ctx.fillText(pillText, x + 68, cy + 8, w - 84);
  ctx.restore();
}

async function renderEditorialFlyer4x5(params: {
  brandKit: CreativeBrandKit;
  kicker: string;
  headline: string;
  subheadline: string;
  bullets: string[];
  cta: string;
  photoImg: HTMLImageElement | null;
  logoImg: HTMLImageElement | null;
  slideBadge?: string;
  darkTheme?: boolean;
  showTablet?: boolean;
}): Promise<Blob> {
  const { brandKit, kicker, headline, subheadline, bullets, cta, photoImg, logoImg, slideBadge, darkTheme, showTablet = true } = params;
  const width = 1080;
  const height = 1350;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D unavailable');

  const primary = brandKit.primary_color || '#A71929';
  const secondary = brandKit.secondary_color || '#24070B';
  const cleanName = brandKit.name && brandKit.name.toLowerCase() !== 'general' ? brandKit.name : 'Arias CRM';

  // 1. Base editorial background
  ctx.fillStyle = darkTheme ? secondary : '#FAF8F8';
  ctx.fillRect(0, 0, width, height);

  // 2. Real HD Commercial Photography on right / full canvas with editorial readability fade
  if (photoImg) {
    drawCoverPhoto(ctx, photoImg, darkTheme ? 0 : 280, 0, darkTheme ? width : width - 280, height - 150, 0.52, 0.22);

    const fade = ctx.createLinearGradient(0, 0, width, 0);
    if (darkTheme) {
      fade.addColorStop(0, `${secondary}F5`);
      fade.addColorStop(0.58, `${secondary}CC`);
      fade.addColorStop(1, `${secondary}AA`);
    } else {
      fade.addColorStop(0, '#FAF8F8');
      fade.addColorStop(0.42, '#FAF8F8');
      fade.addColorStop(0.62, 'rgba(250,248,248,0.68)');
      fade.addColorStop(0.82, 'rgba(250,248,248,0.06)');
      fade.addColorStop(1, 'rgba(250,248,248,0.0)');
    }
    ctx.fillStyle = fade;
    ctx.fillRect(0, 0, width, height - 150);

    // Subtle bottom fade to ground the 3D tablet & pills
    const botFade = ctx.createLinearGradient(0, height - 480, 0, height - 150);
    botFade.addColorStop(0, 'rgba(250,248,248,0)');
    botFade.addColorStop(1, darkTheme ? `${secondary}EE` : 'rgba(250,248,248,0.92)');
    ctx.fillStyle = botFade;
    ctx.fillRect(0, height - 480, width, 330);
  }

  // 3. Signature Top-Right Curved Brand Ribbon
  drawCurvedBrandRibbon(ctx, width, height, primary, secondary);

  // 4. Official Brand Lockup Top-Left + Optional Carousel Slide Pill
  drawBrandLockup(ctx, brandKit, logoImg, 64, 56, Boolean(darkTheme));

  if (slideBadge) {
    ctx.save();
    drawRoundedRect(ctx, width - 196, 62, 132, 48, 24);
    ctx.fillStyle = 'rgba(15,23,42,0.82)';
    ctx.fill();
    ctx.font = '800 21px "Plus Jakarta Sans", "Segoe UI", system-ui, sans-serif';
    ctx.fillStyle = '#FFFFFF';
    ctx.textAlign = 'center';
    ctx.fillText(slideBadge, width - 130, 93);
    ctx.restore();
  }

  // 5. Kicker pill + Bold 2-Tone Editorial Headline (Left column, ZERO overlap with portrait!)
  const leftMaxW = showTablet ? 580 : 640;
  let cursorY = 192;
  ctx.font = '800 20px "Plus Jakarta Sans", "Segoe UI", system-ui, sans-serif';
  ctx.fillStyle = darkTheme ? '#FCA5A5' : primary;
  ctx.fillText(kicker.toUpperCase().slice(0, 32), 64, cursorY);

  cursorY += 72;
  const headSize = 68;
  ctx.font = `900 ${headSize}px "Plus Jakarta Sans", "Segoe UI", system-ui, sans-serif`;
  const headLines = wrapTextLines(ctx, headline, leftMaxW, 3);
  headLines.forEach((line, idx) => {
    ctx.fillStyle =
      idx === headLines.length - 1 && headLines.length > 1
        ? darkTheme
          ? '#F87171'
          : primary
        : darkTheme
          ? '#FFFFFF'
          : secondary;
    ctx.fillText(line, 64, cursorY);
    cursorY += headSize + 10;
  });

  // 6. Crisp Subheadline
  cursorY += 10;
  ctx.font = '500 28px "Plus Jakarta Sans", "Segoe UI", system-ui, sans-serif';
  ctx.fillStyle = darkTheme ? '#E2E8F0' : '#334155';
  const subLines = wrapTextLines(ctx, subheadline, leftMaxW - 20, 3);
  for (const line of subLines) {
    ctx.fillText(line, 64, cursorY);
    cursorY += 38;
  }

  // 7. Glassmorphic Benefit Pills (Bottom-Left) + 3D Software Tablet Mockup (Bottom-Right)
  const pillTop = Math.min(820, Math.max(cursorY + 34, 700));
  const pillW = showTablet ? 470 : 620;
  const pillH = 74;
  bullets.slice(0, 3).forEach((b, idx) => {
    drawGlassBenefitPill(ctx, 64, pillTop + idx * (pillH + 16), pillW, pillH, b, primary, Boolean(darkTheme));
  });

  if (showTablet) {
    drawSoftwareTabletMockup(ctx, 560, pillTop + 10, 472, 332, brandKit, -2.0);
  }

  // 8. Crisp White Bottom Footer Bar with Brand CTA Button (exact Planning flyer finish!)
  const footerY = height - 152;
  ctx.fillStyle = darkTheme ? 'rgba(15,23,42,0.92)' : '#FFFFFF';
  ctx.fillRect(0, footerY, width, 152);
  ctx.fillStyle = darkTheme ? 'rgba(255,255,255,0.12)' : '#E2E8F0';
  ctx.fillRect(0, footerY, width, 2);

  // Primary CTA Pill Button
  ctx.save();
  drawRoundedRect(ctx, 64, footerY + 34, 470, 82, 41);
  const btnGrad = ctx.createLinearGradient(64, footerY + 34, 534, footerY + 116);
  btnGrad.addColorStop(0, primary);
  btnGrad.addColorStop(1, secondary);
  ctx.fillStyle = btnGrad;
  ctx.shadowColor = `${primary}44`;
  ctx.shadowBlur = 18;
  ctx.shadowOffsetY = 6;
  ctx.fill();
  ctx.shadowBlur = 0;
  ctx.shadowOffsetY = 0;

  ctx.font = '800 28px "Plus Jakarta Sans", "Segoe UI", system-ui, sans-serif';
  ctx.fillStyle = '#FFFFFF';
  ctx.textAlign = 'center';
  ctx.fillText(`${cta.toUpperCase().slice(0, 26)}  →`, 299, footerY + 85);
  ctx.restore();

  // Right callout + illustrative note
  ctx.textAlign = 'right';
  ctx.font = '800 28px "Plus Jakarta Sans", "Segoe UI", system-ui, sans-serif';
  ctx.fillStyle = darkTheme ? '#FFFFFF' : secondary;
  ctx.fillText(`Escriba «${cleanName.split(' ').pop()?.toUpperCase() || 'DEMO'}»`, width - 64, footerY + 72);
  ctx.font = '500 18px "Plus Jakarta Sans", "Segoe UI", system-ui, sans-serif';
  ctx.fillStyle = darkTheme ? '#94A3B8' : '#64748B';
  ctx.fillText('Imagen ilustrativa · Calidad profesional', width - 64, footerY + 106);
  ctx.textAlign = 'left';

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
}): Promise<Blob> {
  const { brandKit, kicker, headline, subheadline, cta, photoImg, logoImg } = params;
  const width = 1080;
  const height = 1920;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D unavailable');

  const primary = brandKit.primary_color || '#A71929';
  const secondary = brandKit.secondary_color || '#24070B';

  // 1. Full-bleed commercial photo + rich dark cinema vignette (exact Thumb.tsx look!)
  ctx.fillStyle = secondary;
  ctx.fillRect(0, 0, width, height);
  if (photoImg) {
    drawCoverPhoto(ctx, photoImg, 0, 0, width, height, 0.5, 0.25);
  }
  const vig = ctx.createLinearGradient(0, 0, 0, height);
  vig.addColorStop(0, 'rgba(18, 6, 10, 0.72)');
  vig.addColorStop(0.35, 'rgba(18, 6, 10, 0.45)');
  vig.addColorStop(0.65, 'rgba(18, 6, 10, 0.82)');
  vig.addColorStop(1, 'rgba(12, 4, 8, 0.96)');
  ctx.fillStyle = vig;
  ctx.fillRect(0, 0, width, height);

  // 2. Top-right brand ribbon + Top-left white brand pill
  drawCurvedBrandRibbon(ctx, width, 1300, primary, secondary);
  drawBrandLockup(ctx, brandKit, logoImg, 68, 92, true);

  // 3. Dramatic 9:16 Hook Headline
  let y = 320;
  const kickerTxt = kicker.toUpperCase().slice(0, 26);
  ctx.font = '800 21px "Plus Jakarta Sans", "Segoe UI", system-ui, sans-serif';
  const kickerPillW = Math.min(width - 136, Math.max(210, ctx.measureText(kickerTxt).width + 52));
  drawRoundedRect(ctx, 68, y - 34, kickerPillW, 46, 23);
  ctx.fillStyle = primary;
  ctx.fill();
  ctx.fillStyle = '#FFFFFF';
  ctx.fillText(kickerTxt, 94, y - 4);

  y += 105;
  ctx.font = '900 84px "Plus Jakarta Sans", "Segoe UI", system-ui, sans-serif';
  const lines = wrapTextLines(ctx, headline.toUpperCase(), width - 136, 3);
  lines.forEach((ln, idx) => {
    ctx.fillStyle = idx === lines.length - 1 && lines.length > 1 ? '#FCA5A5' : '#FFFFFF';
    ctx.shadowColor = 'rgba(0,0,0,0.45)';
    ctx.shadowBlur = 16;
    ctx.fillText(ln, 68, y);
    ctx.shadowBlur = 0;
    y += 94;
  });

  // 4. Centerpiece 3D Software Tablet Mockup (clamped cleanly above subheadline)
  const tabletY = Math.min(890, Math.max(y + 38, 820));
  drawSoftwareTabletMockup(ctx, 110, tabletY, 860, 560, brandKit, -1.6);

  // 5. Subheadline + Bold CTA Pill
  ctx.font = '600 32px "Plus Jakarta Sans", "Segoe UI", system-ui, sans-serif';
  ctx.fillStyle = '#E2E8F0';
  ctx.textAlign = 'center';
  const subLines = wrapTextLines(ctx, subheadline, width - 140, 3);
  const subStartY = subLines.length >= 3 ? 1496 : 1520;
  subLines.forEach((ln, i) => ctx.fillText(ln, width / 2, subStartY + i * 42));

  ctx.save();
  drawRoundedRect(ctx, 130, 1650, width - 260, 108, 54);
  ctx.fillStyle = primary;
  ctx.shadowColor = `${primary}66`;
  ctx.shadowBlur = 24;
  ctx.fill();
  ctx.shadowBlur = 0;
  ctx.font = '900 36px "Plus Jakarta Sans", "Segoe UI", system-ui, sans-serif';
  ctx.fillStyle = '#FFFFFF';
  ctx.fillText(`${cta.toUpperCase().slice(0, 28)}  →`, width / 2, 1718);
  ctx.restore();

  ctx.font = '600 22px "Plus Jakarta Sans", "Segoe UI", system-ui, sans-serif';
  ctx.fillStyle = '#94A3B8';
  ctx.fillText('Portada 9:16 HD · Imagen ilustrativa', width / 2, 1828);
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
  options?: { topic?: string; objective?: string; customPhotoUrl?: string | null },
): Promise<RenderedCreativeAsset[]> {
  const stockUrl = pickCommercialStockPhoto(
    options?.topic || brief.headline,
    options?.objective || brief.subheadline,
    options?.customPhotoUrl || brief.background_image_url,
  );

  const [logoImg, photoImg] = await Promise.all([
    loadImgSafe(brandKit.logo_url || brandKit.logo_white_url),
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
    for (const slide of brief.slides) {
      const isLast = slide.slide_number === total;
      const blob = await renderEditorialFlyer4x5({
        brandKit,
        kicker: slide.kicker || brandKit.name,
        headline: slide.headline,
        subheadline: slide.body,
        bullets: [slide.highlight, ...(isLast ? brief.bullets.slice(0, 2) : [])].filter(Boolean),
        cta: isLast ? brief.cta : 'Deslice para ver más',
        photoImg,
        logoImg,
        slideBadge: `${slide.slide_number} / ${total}`,
        darkTheme: isLast,
        showTablet: slide.slide_number === 1 || slide.slide_number === 3,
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
      headline: brief.reel_script?.hook_overlay?.join(' ') || brief.headline,
      subheadline: brief.subheadline,
      cta: brief.cta,
      photoImg,
      logoImg,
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

  const blob = await renderEditorialFlyer4x5({
    brandKit,
    kicker: brief.kicker || brandKit.name,
    headline: brief.headline,
    subheadline: brief.subheadline,
    bullets: brief.bullets,
    cta: brief.cta,
    photoImg,
    logoImg,
    darkTheme: false,
    showTablet: true,
  });

  return [
    {
      fileName: 'flyer_4_5_hd.jpg',
      blob,
      previewDataUrl: await toPreview(blob),
      label: 'Flyer 4:5 HD (1080×1350)',
    },
  ];
}
