import type {
  CreativeBrandKit,
  CreativeBriefPayload,
  CreativeFormat,
} from '../../services/creativeAgentService';

/**
 * High-Resolution Deterministic Vector Canvas Compositor (1080x1350 4:5 & 1080x1920 9:16).
 * Keeps logo PNG, Brand Kit hex palette, typography hierarchy, glassmorphic cards, and margins
 * 100% crisp with zero AI-hallucinated text.
 */

function loadImgSafe(url?: string | null): Promise<HTMLImageElement | null> {
  if (!url) return Promise.resolve(null);
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    const timer = window.setTimeout(() => resolve(null), 7000);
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
  const lines: string[] = [];
  let current = '';
  for (const word of words) {
    const test = current ? `${current} ${word}` : word;
    if (ctx.measureText(test).width <= maxWidth) {
      current = test;
    } else {
      if (current) lines.push(current);
      current = word;
      if (lines.length >= maxLines - 1) break;
    }
  }
  if (current && lines.length < maxLines) lines.push(current);
  return lines;
}

function drawBrandHeader(
  ctx: CanvasRenderingContext2D,
  brandKit: CreativeBrandKit,
  logoImg: HTMLImageElement | null,
  x: number,
  y: number,
  darkBg: boolean,
) {
  const primary = brandKit.primary_color || '#0176D3';
  const secondary = brandKit.secondary_color || '#032D60';

  // Crisp brand pill
  ctx.save();
  drawRoundedRect(ctx, x, y, 360, 72, 36);
  ctx.fillStyle = darkBg ? 'rgba(255,255,255,0.12)' : '#FFFFFF';
  ctx.fill();
  ctx.strokeStyle = darkBg ? 'rgba(255,255,255,0.22)' : 'rgba(15,23,42,0.09)';
  ctx.lineWidth = 2;
  ctx.stroke();

  if (logoImg) {
    const maxH = 44;
    const maxW = 140;
    const ratio = Math.min(maxW / logoImg.width, maxH / logoImg.height);
    const dw = logoImg.width * ratio;
    const dh = logoImg.height * ratio;
    ctx.drawImage(logoImg, x + 22, y + (72 - dh) / 2, dw, dh);

    ctx.font = '800 22px "Plus Jakarta Sans", "Segoe UI", system-ui, sans-serif';
    ctx.fillStyle = darkBg ? '#FFFFFF' : secondary;
    ctx.fillText(brandKit.name.slice(0, 18), x + 22 + dw + 14, y + 44);
  } else {
    // Clean geometric monogram circle
    ctx.beginPath();
    ctx.arc(x + 36, y + 36, 20, 0, Math.PI * 2);
    ctx.fillStyle = primary;
    ctx.fill();
    ctx.font = '900 22px "Plus Jakarta Sans", "Segoe UI", system-ui, sans-serif';
    ctx.fillStyle = '#FFFFFF';
    ctx.textAlign = 'center';
    ctx.fillText((brandKit.name || 'A')[0].toUpperCase(), x + 36, y + 44);
    ctx.textAlign = 'left';

    ctx.font = '800 25px "Plus Jakarta Sans", "Segoe UI", system-ui, sans-serif';
    ctx.fillStyle = darkBg ? '#FFFFFF' : secondary;
    ctx.fillText(brandKit.name.slice(0, 20), x + 68, y + 45);
  }
  ctx.restore();
}

async function renderSingleCardCanvas(params: {
  width: number;
  height: number;
  brandKit: CreativeBrandKit;
  kicker: string;
  headline: string;
  subheadline: string;
  bullets: string[];
  cta: string;
  bgImg: HTMLImageElement | null;
  logoImg: HTMLImageElement | null;
  slideBadge?: string;
  darkTheme?: boolean;
}): Promise<Blob> {
  const { width, height, brandKit, kicker, headline, subheadline, bullets, cta, bgImg, logoImg, slideBadge, darkTheme } = params;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D unavailable');

  const primary = brandKit.primary_color || '#0176D3';
  const secondary = brandKit.secondary_color || '#032D60';
  const surface = darkTheme ? '#0B1220' : brandKit.surface_color || '#FAFBFD';

  // 1. Base surface
  ctx.fillStyle = surface;
  ctx.fillRect(0, 0, width, height);

  // 2. Optional AI/stock commercial background photography blended cleanly on right/full
  if (bgImg) {
    ctx.save();
    const scale = Math.max(width / bgImg.width, height / bgImg.height);
    const dw = bgImg.width * scale;
    const dh = bgImg.height * scale;
    ctx.drawImage(bgImg, (width - dw) / 2, (height - dh) / 2, dw, dh);

    // Editorial readability scrim
    const grad = ctx.createLinearGradient(0, 0, width, height);
    if (darkTheme) {
      grad.addColorStop(0, 'rgba(11,18,32,0.92)');
      grad.addColorStop(0.55, 'rgba(11,18,32,0.72)');
      grad.addColorStop(1, 'rgba(11,18,32,0.88)');
    } else {
      grad.addColorStop(0, 'rgba(255,255,255,0.96)');
      grad.addColorStop(0.48, 'rgba(255,255,255,0.84)');
      grad.addColorStop(1, 'rgba(248,250,252,0.58)');
    }
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, width, height);
    ctx.restore();
  }

  // 3. Signature Brand Ribbon Swoosh (top-right geometric accent)
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(width * 0.54, 0);
  ctx.quadraticCurveTo(width * 0.78, height * 0.14, width, height * 0.18);
  ctx.lineTo(width, 0);
  ctx.closePath();
  const ribbonGrad = ctx.createLinearGradient(width * 0.54, 0, width, height * 0.22);
  ribbonGrad.addColorStop(0, primary);
  ribbonGrad.addColorStop(1, secondary);
  ctx.fillStyle = ribbonGrad;
  ctx.fill();

  // Subtle bottom corner arc
  ctx.beginPath();
  ctx.arc(width + 40, height + 40, 290, Math.PI, Math.PI * 1.5);
  ctx.fillStyle = darkTheme ? 'rgba(255,255,255,0.05)' : `${primary}14`;
  ctx.fill();
  ctx.restore();

  // 4. Top Brand Pill + Optional Slide Counter
  drawBrandHeader(ctx, brandKit, logoImg, 72, 68, Boolean(darkTheme));

  if (slideBadge) {
    ctx.save();
    drawRoundedRect(ctx, width - 210, 78, 138, 52, 26);
    ctx.fillStyle = darkTheme ? 'rgba(255,255,255,0.14)' : secondary;
    ctx.fill();
    ctx.font = '800 22px "Plus Jakarta Sans", "Segoe UI", system-ui, sans-serif';
    ctx.fillStyle = '#FFFFFF';
    ctx.textAlign = 'center';
    ctx.fillText(slideBadge, width - 141, 112);
    ctx.restore();
  }

  // 5. Kicker bar
  const contentTop = height > 1500 ? 250 : 210;
  ctx.fillStyle = primary;
  drawRoundedRect(ctx, 72, contentTop, 64, 7, 4);
  ctx.fill();

  ctx.font = '800 22px "Plus Jakarta Sans", "Segoe UI", system-ui, sans-serif';
  ctx.fillStyle = darkTheme ? '#93C5FD' : primary;
  ctx.fillText(kicker.toUpperCase().slice(0, 32), 152, contentTop + 10);

  // 6. Bold Editorial Headline (auto-wrapped, max 3 lines — zero overflow!)
  const headSize = height > 1500 ? 82 : 70;
  ctx.font = `900 ${headSize}px "Plus Jakarta Sans", "Segoe UI", system-ui, sans-serif`;
  ctx.fillStyle = darkTheme ? '#FFFFFF' : secondary;
  const headLines = wrapTextLines(ctx, headline, width - 144, 3);
  let cursorY = contentTop + 98;
  headLines.forEach((line, idx) => {
    if (idx === headLines.length - 1 && headLines.length > 1) {
      ctx.fillStyle = darkTheme ? '#60A5FA' : primary;
    }
    ctx.fillText(line, 72, cursorY);
    cursorY += headSize + 14;
  });

  // 7. Subheadline
  cursorY += 16;
  ctx.font = '500 32px "Plus Jakarta Sans", "Segoe UI", system-ui, sans-serif';
  ctx.fillStyle = darkTheme ? '#CBD5E1' : '#334155';
  const subLines = wrapTextLines(ctx, subheadline, width - 160, 3);
  for (const line of subLines) {
    ctx.fillText(line, 72, cursorY);
    cursorY += 44;
  }

  // 8. Glassmorphic Benefit Cards
  cursorY += 36;
  const cardW = width - 144;
  const pillH = 92;
  const shownBullets = bullets.slice(0, 3);
  for (let i = 0; i < shownBullets.length; i++) {
    const by = cursorY + i * (pillH + 20);
    ctx.save();
    drawRoundedRect(ctx, 72, by, cardW, pillH, 22);
    ctx.fillStyle = darkTheme ? 'rgba(255,255,255,0.08)' : 'rgba(255,255,255,0.92)';
    ctx.fill();
    ctx.strokeStyle = darkTheme ? 'rgba(255,255,255,0.16)' : 'rgba(15,23,42,0.08)';
    ctx.lineWidth = 2;
    ctx.stroke();

    // Check circle
    ctx.beginPath();
    ctx.arc(124, by + pillH / 2, 22, 0, Math.PI * 2);
    ctx.fillStyle = primary;
    ctx.fill();
    ctx.strokeStyle = '#FFFFFF';
    ctx.lineWidth = 4;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(115, by + pillH / 2);
    ctx.lineTo(122, by + pillH / 2 + 7);
    ctx.lineTo(135, by + pillH / 2 - 7);
    ctx.stroke();

    ctx.font = '700 30px "Plus Jakarta Sans", "Segoe UI", system-ui, sans-serif';
    ctx.fillStyle = darkTheme ? '#F8FAFC' : '#0F172A';
    ctx.fillText(shownBullets[i].slice(0, 44), 168, by + pillH / 2 + 10);
    ctx.restore();
  }

  // 9. Bottom Action CTA Pill + Privacy/Illustrative Footer
  const ctaY = height - 188;
  ctx.save();
  drawRoundedRect(ctx, 72, ctaY, width - 144, 96, 26);
  const ctaGrad = ctx.createLinearGradient(72, ctaY, width - 72, ctaY + 96);
  ctaGrad.addColorStop(0, primary);
  ctaGrad.addColorStop(1, secondary);
  ctx.fillStyle = ctaGrad;
  ctx.fill();

  ctx.font = '800 34px "Plus Jakarta Sans", "Segoe UI", system-ui, sans-serif';
  ctx.fillStyle = '#FFFFFF';
  ctx.textAlign = 'center';
  ctx.fillText(`${cta}  →`, width / 2, ctaY + 59);
  ctx.restore();

  ctx.font = '600 20px "Plus Jakarta Sans", "Segoe UI", system-ui, sans-serif';
  ctx.fillStyle = darkTheme ? '#94A3B8' : '#64748B';
  ctx.textAlign = 'center';
  ctx.fillText(`${brandKit.name} · Imagen ilustrativa · Generado con Arias Creative Agent`, width / 2, height - 46);
  ctx.textAlign = 'left';

  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (b) => (b ? resolve(b) : reject(new Error('No se pudo exportar la imagen HD'))),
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
): Promise<RenderedCreativeAsset[]> {
  const darkTheme = brief.layout_variant === 'showcase_dark';
  const [logoImg, bgImg] = await Promise.all([
    loadImgSafe(darkTheme && brandKit.logo_white_url ? brandKit.logo_white_url : brandKit.logo_url),
    loadImgSafe(brief.background_image_url),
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
      const blob = await renderSingleCardCanvas({
        width: 1080,
        height: 1350,
        brandKit,
        kicker: slide.kicker || brandKit.name,
        headline: slide.headline,
        subheadline: slide.body,
        bullets: [slide.highlight, ...(slide.slide_number === total ? [brief.cta] : [])].filter(Boolean),
        cta: slide.slide_number === total ? brief.cta : 'Deslice para continuar',
        bgImg: slide.slide_number === 1 ? bgImg : null,
        logoImg,
        slideBadge: `${slide.slide_number} / ${total}`,
        darkTheme: slide.slide_number === total || darkTheme,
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
    const blob = await renderSingleCardCanvas({
      width: 1080,
      height: 1920,
      brandKit,
      kicker: `REEL 9:16 · ${brandKit.name.toUpperCase()}`,
      headline: brief.reel_script?.hook_overlay?.join(' ') || brief.headline,
      subheadline: brief.subheadline,
      bullets: brief.bullets,
      cta: brief.cta,
      bgImg,
      logoImg,
      slideBadge: '9:16 HD',
      darkTheme: true,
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

  const blob = await renderSingleCardCanvas({
    width: 1080,
    height: 1350,
    brandKit,
    kicker: brief.kicker || brandKit.name,
    headline: brief.headline,
    subheadline: brief.subheadline,
    bullets: brief.bullets,
    cta: brief.cta,
    bgImg,
    logoImg,
    darkTheme,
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
