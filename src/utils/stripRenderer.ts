import { FILM_FILTER_MAP } from '../data/filters';
import { FRAME_STYLE_MAP, STRIP_TEMPLATE_MAP } from '../data/strips';
import type { CapturedShot, FilterId, FrameStyleId, StripConfig, StripTemplateId } from '../types';

function clampByte(v: number): number {
  return v < 0 ? 0 : v > 255 ? 255 : v;
}

/**
 * Pixel-accurate HTML5 Canvas color grade, split-tone, matte fade, film grain,
 * and radial lens vignette matching each of the 15 Film Filters.
 */
export function applyFilmFilterToCanvas(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  filterId: FilterId,
  seedOffset = 0
) {
  const spec = FILM_FILTER_MAP[filterId];
  if (!spec) return;
  const p = spec.params;

  const imgData = ctx.getImageData(0, 0, width, height);
  const d = imgData.data;

  const contrastFactor = p.contrast;
  const brightness = p.brightness;
  const sat = p.saturation;
  const sepia = p.sepia;
  const gray = p.grayscale;
  const [sr, sg, sb] = p.rgbShift;
  const [shR, shG, shB] = p.shadowTint;
  const [hiR, hiG, hiB] = p.highlightTint;
  const fadeLift = p.fade * 255;
  const fadeScale = 1 - p.fade * 0.55;
  const grainAmp = p.grain * 38;
  const vignetteStrength = p.vignette;

  const halfW = width * 0.5;
  const halfH = height * 0.5;
  const maxDistSq = halfW * halfW + halfH * halfH;

  // Fast deterministic PRNG for organic film grain
  let seed = (1337 + seedOffset * 7919) | 0;

  for (let y = 0; y < height; y++) {
    const dy = y - halfH;
    const dySq = dy * dy;
    for (let x = 0; x < width; x++) {
      const idx = (y * width + x) * 4;
      let r = d[idx] * brightness;
      let g = d[idx + 1] * brightness;
      let b = d[idx + 2] * brightness;

      // Contrast around mid-gray (128)
      r = (r - 128) * contrastFactor + 128;
      g = (g - 128) * contrastFactor + 128;
      b = (b - 128) * contrastFactor + 128;

      // Saturation / Grayscale
      const luma = 0.299 * r + 0.587 * g + 0.114 * b;
      const effSat = gray > 0 ? sat * (1 - gray) : sat;
      r = luma + (r - luma) * effSat;
      g = luma + (g - luma) * effSat;
      b = luma + (b - luma) * effSat;

      // Sepia matrix mix
      if (sepia > 0) {
        const tr = r * 0.393 + g * 0.769 + b * 0.189;
        const tg = r * 0.349 + g * 0.686 + b * 0.168;
        const tb = r * 0.272 + g * 0.534 + b * 0.131;
        r = r + (tr - r) * sepia;
        g = g + (tg - g) * sepia;
        b = b + (tb - b) * sepia;
      }

      // Split-tone shadow & highlight tinting
      const normLuma = Math.max(0, Math.min(1, luma / 255));
      const shadowW = (1 - normLuma) * (1 - normLuma);
      const highW = normLuma * normLuma;

      r += sr + shR * shadowW + hiR * highW;
      g += sg + shG * shadowW + hiG * highW;
      b += sb + shB * shadowW + hiB * highW;

      // Matte fade (lifted blacks)
      if (fadeLift > 0) {
        r = r * fadeScale + fadeLift;
        g = g * fadeScale + fadeLift;
        b = b * fadeScale + fadeLift;
      }

      // Procedural monochrome film grain
      if (grainAmp > 0.5) {
        seed = (seed * 1664525 + 1013904223) | 0;
        const noise = (((seed >>> 16) & 0xff) / 127.5 - 1) * grainAmp;
        r += noise;
        g += noise;
        b += noise;
      }

      // Radial lens vignette
      if (vignetteStrength > 0.01) {
        const dx = x - halfW;
        const distRatio = (dx * dx + dySq) / maxDistSq;
        const vig = 1 - Math.max(0, distRatio - 0.18) * vignetteStrength * 1.12;
        r *= vig;
        g *= vig;
        b *= vig;
      }

      d[idx] = clampByte(r);
      d[idx + 1] = clampByte(g);
      d[idx + 2] = clampByte(b);
    }
  }

  ctx.putImageData(imgData, 0, 0);
}

/** Helper to load an HTMLImageElement from a data URL or path */
export function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = (e) => reject(e);
    img.src = src;
  });
}

/** Draw image centered with object-fit: cover semantics into a destination rect */
function drawCoverImage(
  ctx: CanvasRenderingContext2D,
  img: CanvasImageSource,
  srcW: number,
  srcH: number,
  dx: number,
  dy: number,
  dw: number,
  dh: number
) {
  const srcRatio = srcW / srcH;
  const dstRatio = dw / dh;
  let sx = 0;
  let sy = 0;
  let sw = srcW;
  let sh = srcH;

  if (srcRatio > dstRatio) {
    sw = srcH * dstRatio;
    sx = (srcW - sw) * 0.5;
  } else {
    sh = srcW / dstRatio;
    sy = (srcH - sh) * 0.5;
  }
  ctx.drawImage(img, sx, sy, sw, sh, dx, dy, dw, dh);
}

/** Paint each of the 5 tactile physical frame substrates */
function paintFrameSubstrate(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  frameStyle: FrameStyleId
) {
  const spec = FRAME_STYLE_MAP[frameStyle];
  ctx.fillStyle = spec.backgroundHex;
  ctx.fillRect(0, 0, w, h);

  if (frameStyle === 'white-matte') {
    // Subtle cotton paper tooth
    ctx.fillStyle = 'rgba(130, 122, 108, 0.035)';
    for (let i = 0; i < 650; i++) {
      const px = (i * 197) % w;
      const py = (i * 353) % h;
      ctx.fillRect(px, py, 2, 2);
    }
  } else if (frameStyle === 'darkroom-black') {
    // Subtle matte carbon texture & faint inner hairline frame
    ctx.strokeStyle = 'rgba(245, 242, 235, 0.1)';
    ctx.lineWidth = 2;
    ctx.strokeRect(14, 14, w - 28, h - 28);
  } else if (frameStyle === 'vintage-paper') {
    // Aged stock gradient + warm corner foxing + delicate paper fold creases
    const grad = ctx.createRadialGradient(w * 0.5, h * 0.45, w * 0.1, w * 0.5, h * 0.5, h * 0.72);
    grad.addColorStop(0, 'rgba(255, 248, 232, 0.25)');
    grad.addColorStop(0.75, 'rgba(196, 174, 134, 0.18)');
    grad.addColorStop(1, 'rgba(132, 105, 68, 0.34)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    // Subtle diagonal paper crease highlights & shadows
    ctx.save();
    ctx.strokeStyle = 'rgba(92, 72, 46, 0.12)';
    ctx.lineWidth = 2;
    const creases = [
      [0, h * 0.24, w * 0.42, h * 0.31],
      [w * 0.58, h * 0.14, w, h * 0.21],
      [0, h * 0.67, w * 0.68, h * 0.72],
      [w * 0.35, h * 0.85, w, h * 0.92],
    ];
    for (const [x1, y1, x2, y2] of creases) {
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(x2, y2);
      ctx.stroke();
      ctx.strokeStyle = 'rgba(255, 250, 238, 0.28)';
      ctx.beginPath();
      ctx.moveTo(x1, y1 + 2);
      ctx.lineTo(x2, y2 + 2);
      ctx.stroke();
      ctx.strokeStyle = 'rgba(92, 72, 46, 0.12)';
    }

    // Fine organic fiber flecks
    ctx.fillStyle = 'rgba(104, 82, 54, 0.14)';
    for (let i = 0; i < 420; i++) {
      const fx = (i * 263 + 19) % w;
      const fy = (i * 449 + 37) % h;
      ctx.fillRect(fx, fy, (i % 4) + 1, 1);
    }
    ctx.restore();
  } else if (frameStyle === 'film-35mm') {
    // 35mm sprocket holes along left & right edges + amber emulsion edge codes
    ctx.save();
    const holeW = 16;
    const holeH = 24;
    const pitch = 46;
    ctx.fillStyle = '#F5F2EB';
    for (let y = 22; y < h - 24; y += pitch) {
      // Left sprocket
      roundRectPath(ctx, 11, y, holeW, holeH, 4);
      ctx.fill();
      // Right sprocket
      roundRectPath(ctx, w - 11 - holeW, y, holeW, holeH, 4);
      ctx.fill();
    }

    // Amber edge markings rotated along side rails
    ctx.fillStyle = '#D98A2B';
    ctx.font = '600 11px "IBM Plex Mono", monospace';
    ctx.textAlign = 'center';
    for (let i = 0; i < 4; i++) {
      const my = Math.round(((i + 0.5) / 4) * (h - 220)) + 40;
      ctx.save();
      ctx.translate(33, my);
      ctx.rotate(-Math.PI / 2);
      ctx.fillText(`KODAK 400TX   ${12 + i}A`, 0, 0);
      ctx.restore();

      ctx.save();
      ctx.translate(w - 33, my);
      ctx.rotate(Math.PI / 2);
      ctx.fillText(`SAFETY FILM   ${12 + i}`, 0, 0);
      ctx.restore();
    }
    ctx.restore();
  } else if (frameStyle === 'gingham-grid') {
    // Woven warm crimson-and-linen gingham pattern
    const cell = 32;
    ctx.fillStyle = 'rgba(201, 74, 56, 0.11)';
    for (let x = 0; x < w; x += cell * 2) {
      ctx.fillRect(x, 0, cell, h);
    }
    for (let y = 0; y < h; y += cell * 2) {
      ctx.fillRect(0, y, w, cell);
    }
    // Crisp white inner photo-card mat backing for the footer area
    ctx.strokeStyle = 'rgba(139, 38, 26, 0.22)';
    ctx.lineWidth = 2;
    ctx.strokeRect(14, 14, w - 28, h - 28);
  }
}

function roundRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

/**
 * Render a single filtered preview data URL (used right after shutter capture).
 */
export async function renderSingleFilteredPhoto(
  rawDataUrl: string,
  filterId: FilterId,
  maxWidth = 640
): Promise<string> {
  const img = await loadImage(rawDataUrl);
  const scale = Math.min(1, maxWidth / img.width);
  const w = Math.max(1, Math.round(img.width * scale));
  const h = Math.max(1, Math.round(img.height * scale));
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return rawDataUrl;
  ctx.drawImage(img, 0, 0, w, h);
  applyFilmFilterToCanvas(ctx, w, h, filterId, 1);
  return canvas.toDataURL('image/jpeg', 0.92);
}

/**
 * Renders the complete high-resolution photo strip onto a Canvas element.
 * Supports optional `motionFrameIndex` to render synchronized animation frames for GIF/WebM.
 */
export async function renderPhotoStripCanvas(
  shots: Array<CapturedShot | null>,
  config: StripConfig,
  options?: {
    scale?: number;
    motionFrameIndex?: number;
    preloadedImages?: Array<HTMLImageElement | null>;
  }
): Promise<HTMLCanvasElement> {
  const template = STRIP_TEMPLATE_MAP[config.templateId];
  const frameSpec = FRAME_STYLE_MAP[config.frameStyle];
  const scale = options?.scale ?? 1;

  const canvas = document.createElement('canvas');
  canvas.width = Math.round(template.canvasWidth * scale);
  canvas.height = Math.round(template.canvasHeight * scale);
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return canvas;

  ctx.save();
  ctx.scale(scale, scale);

  // 1. Substrate / frame background
  paintFrameSubstrate(ctx, template.canvasWidth, template.canvasHeight, config.frameStyle);

  // Offscreen slot filter canvas (reused per slot)
  const slotCanvas = document.createElement('canvas');
  const slotCtx = slotCanvas.getContext('2d', { willReadFrequently: true });

  // 2. Render each photo slot
  for (let i = 0; i < template.slots.length; i++) {
    const slot = template.slots[i];
    const shot = shots[i] ?? null;

    // Slight horizontal inset when 35mm sprocket rails are active
    const insetX = config.frameStyle === 'film-35mm' ? 14 : 0;
    const sx = slot.x + insetX;
    const sw = slot.width - insetX * 2;
    const sy = slot.y;
    const sh = slot.height;

    if (shot) {
      let img: HTMLImageElement | null = options?.preloadedImages?.[i] ?? null;
      if (!img) {
        let srcUrl = shot.rawDataUrl;
        if (
          typeof options?.motionFrameIndex === 'number' &&
          shot.motionFrames.length > 0
        ) {
          const frameIdx = options.motionFrameIndex % shot.motionFrames.length;
          srcUrl = shot.motionFrames[frameIdx];
        }
        try {
          img = await loadImage(srcUrl);
        } catch {
          img = null;
        }
      }

      if (img && slotCtx) {
        const effW = Math.max(1, Math.round(sw * Math.min(1, scale)));
        const effH = Math.max(1, Math.round(sh * Math.min(1, scale)));
        slotCanvas.width = effW;
        slotCanvas.height = effH;
        drawCoverImage(slotCtx, img, img.width, img.height, 0, 0, effW, effH);

        const activeFilter: FilterId =
          config.globalFilterId === 'per-shot'
            ? shot.filterId
            : config.globalFilterId;
        applyFilmFilterToCanvas(slotCtx, effW, effH, activeFilter, i + 1);

        ctx.drawImage(slotCanvas, 0, 0, effW, effH, sx, sy, sw, sh);
      }
    } else {
      // Empty archival frame placeholder
      ctx.fillStyle =
        config.frameStyle === 'darkroom-black' || config.frameStyle === 'film-35mm'
          ? '#1F1E1C'
          : '#E8E3D8';
      ctx.fillRect(sx, sy, sw, sh);

      ctx.fillStyle = frameSpec.mutedTextColor;
      ctx.font = '500 18px "IBM Plex Mono", monospace';
      ctx.textAlign = 'center';
      ctx.fillText(`FRAME 0${i + 1}`, sx + sw * 0.5, sy + sh * 0.5 + 6);
    }

    // Crisp 1px physical print edge border around each slot
    ctx.strokeStyle = frameSpec.slotBorderColor;
    ctx.lineWidth = 1.5;
    ctx.strokeRect(sx, sy, sw, sh);

    // Contact sheet film frame numbers (e.g. "01A", "02A"...)
    if (config.templateId === 'contact-2x3') {
      ctx.fillStyle = frameSpec.mutedTextColor;
      ctx.font = '600 14px "IBM Plex Mono", monospace';
      ctx.textAlign = 'left';
      ctx.fillText(`0${i + 1}A`, sx + 4, sy - 8);
      ctx.textAlign = 'right';
      ctx.fillText('▶', sx + sw - 4, sy - 8);
    }
  }

  // 3. Footer imprint, custom event caption, monospace date stamp & film code
  const footer = template.footerRect;
  const fInset = config.frameStyle === 'film-35mm' ? 14 : 0;
  const fx = footer.x + fInset;
  const fw = footer.width - fInset * 2;

  // For gingham, place a clean cream label strip behind footer text so it stays razor legible
  if (config.frameStyle === 'gingham-grid') {
    ctx.fillStyle = 'rgba(250, 246, 239, 0.9)';
    ctx.fillRect(fx, footer.y + 8, fw, footer.height - 16);
    ctx.strokeStyle = 'rgba(139, 38, 26, 0.25)';
    ctx.lineWidth = 1.2;
    ctx.strokeRect(fx, footer.y + 8, fw, footer.height - 16);
  }

  // Thin editorial divider rule at top of footer
  ctx.strokeStyle = frameSpec.slotBorderColor;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(fx, footer.y + 12);
  ctx.lineTo(fx + fw, footer.y + 12);
  ctx.stroke();

  // Custom event caption (centered or top-left)
  const captionText = config.caption.trim();
  if (captionText) {
    ctx.fillStyle = frameSpec.textColor;
    ctx.font = '700 26px "Plus Jakarta Sans", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(captionText.slice(0, 42), fx + fw * 0.5, footer.y + 52);
  }

  // Freehand Doodle / Signature strokes (normalized 0..1 inside footer area)
  if (config.doodleStrokes.length > 0) {
    ctx.save();
    ctx.beginPath();
    ctx.rect(fx, footer.y + 14, fw, footer.height - 54);
    ctx.clip();

    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    for (const stroke of config.doodleStrokes) {
      if (stroke.points.length < 2) continue;
      ctx.strokeStyle = stroke.color;
      ctx.lineWidth = stroke.width;
      ctx.beginPath();
      stroke.points.forEach((pt, idx) => {
        const px = fx + pt.x * fw;
        const py = footer.y + 16 + pt.y * (footer.height - 58);
        if (idx === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      });
      ctx.stroke();
    }
    ctx.restore();
  }

  // Bottom stamp row: Footer imprint ("PHOTOBOOTH STUDIO") + Date Stamp + Film Code
  const bottomY = footer.y + footer.height - 22;
  ctx.fillStyle = frameSpec.textColor;
  ctx.font = '600 17px "IBM Plex Mono", monospace';
  ctx.textAlign = 'left';
  ctx.fillText(
    (config.footerImprint || 'PHOTOBOOTH STUDIO').toUpperCase(),
    fx + 8,
    bottomY
  );

  if (config.showDateStamp) {
    ctx.fillStyle = frameSpec.mutedTextColor;
    ctx.font = '500 16px "IBM Plex Mono", monospace';
    ctx.textAlign = 'right';
    ctx.fillText(config.dateText, fx + fw - 8, bottomY);
  }

  // Tiny archival film code tag underneath
  ctx.fillStyle = frameSpec.mutedTextColor;
  ctx.font = '400 12px "IBM Plex Mono", monospace';
  ctx.textAlign = 'left';
  const activeFilterLabel =
    config.globalFilterId === 'per-shot'
      ? 'MULTI-STOCK'
      : FILM_FILTER_MAP[config.globalFilterId]?.code ?? 'RAW';
  ctx.fillText(
    `${template.filmCode} // ${activeFilterLabel}`,
    fx + 8,
    bottomY + 17
  );

  ctx.restore();
  return canvas;
}

/**
 * Generates decorative analog sample strips for the interactive Entrance workbench
 * (100% client-side procedural photography illustrations — zero external URLs).
 */
export function generateSampleStripDataUrl(
  variant: 'classic' | 'noir' | 'polaroid'
): string {
  const canvas = document.createElement('canvas');
  const isPolaroid = variant === 'polaroid';
  canvas.width = isPolaroid ? 320 : 210;
  canvas.height = isPolaroid ? 390 : 600;
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';

  // Frame background
  if (variant === 'noir') {
    ctx.fillStyle = '#181816';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    // Mini sprocket holes
    ctx.fillStyle = '#F5F2EB';
    for (let y = 14; y < canvas.height - 14; y += 22) {
      ctx.fillRect(5, y, 7, 11);
      ctx.fillRect(canvas.width - 12, y, 7, 11);
    }
  } else if (variant === 'polaroid') {
    ctx.fillStyle = '#EFE6D4';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
  } else {
    ctx.fillStyle = '#FAF8F4';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
  }

  const drawPortraitFrame = (
    x: number,
    y: number,
    w: number,
    h: number,
    palette: [string, string, string],
    pose: number
  ) => {
    ctx.save();
    ctx.beginPath();
    ctx.rect(x, y, w, h);
    ctx.clip();

    // Backdrop
    const bg = ctx.createLinearGradient(x, y, x + w, y + h);
    bg.addColorStop(0, palette[0]);
    bg.addColorStop(1, palette[1]);
    ctx.fillStyle = bg;
    ctx.fillRect(x, y, w, h);

    // Stylized editorial figure
    const cx = x + w * (0.5 + (pose % 2 === 0 ? -0.04 : 0.04));
    const cy = y + h * 0.56;
    const r = Math.min(w, h) * 0.24;

    // Shoulders
    ctx.fillStyle = palette[2];
    ctx.beginPath();
    ctx.ellipse(cx, cy + r * 1.9, r * 1.6, r * 1.0, 0, Math.PI, Math.PI * 2);
    ctx.fill();

    // Head
    ctx.fillStyle = variant === 'noir' ? '#D6D4CE' : '#E8C2A6';
    ctx.beginPath();
    ctx.ellipse(cx, cy - r * 0.1, r * 0.8, r * 0.96, (pose - 1) * 0.09, 0, Math.PI * 2);
    ctx.fill();

    // Hair / Hat silhouette
    ctx.fillStyle = variant === 'noir' ? '#1C1C1A' : '#2C231D';
    ctx.beginPath();
    ctx.arc(cx, cy - r * 0.45, r * 0.85, Math.PI, Math.PI * 2);
    ctx.fill();

    // Accent sunglasses or blush detail
    if (pose === 1) {
      ctx.fillStyle = variant === 'noir' ? '#111' : '#D9381E';
      ctx.fillRect(cx - r * 0.56, cy - r * 0.24, r * 0.46, r * 0.24);
      ctx.fillRect(cx + r * 0.1, cy - r * 0.24, r * 0.46, r * 0.24);
    } else if (pose === 2) {
      ctx.strokeStyle = variant === 'noir' ? '#222' : '#B8893D';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(cx - r * 0.3, cy - r * 0.14, r * 0.22, 0, Math.PI * 2);
      ctx.arc(cx + r * 0.3, cy - r * 0.14, r * 0.22, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Subtle film vignette
    const vig = ctx.createRadialGradient(x + w / 2, y + h / 2, w * 0.2, x + w / 2, y + h / 2, w * 0.8);
    vig.addColorStop(0, 'rgba(0,0,0,0)');
    vig.addColorStop(1, 'rgba(0,0,0,0.28)');
    ctx.fillStyle = vig;
    ctx.fillRect(x, y, w, h);

    ctx.restore();
    ctx.strokeStyle = variant === 'noir' ? '#33322E' : '#DDD8CC';
    ctx.lineWidth = 1;
    ctx.strokeRect(x, y, w, h);
  };

  if (isPolaroid) {
    drawPortraitFrame(22, 22, 276, 265, ['#E5C69A', '#B88A60', '#382B24'], 2);
    ctx.fillStyle = '#3B2F22';
    ctx.font = '600 13px "IBM Plex Mono", monospace';
    ctx.fillText('PHOTOBOOTH STUDIO', 22, 344);
    ctx.fillStyle = '#7A6852';
    ctx.font = '400 11px "IBM Plex Mono", monospace';
    ctx.fillText('SX-70 // 07 DEC 26', 22, 364);
  } else {
    const palettes: Array<[string, string, string]> =
      variant === 'noir'
        ? [
            ['#7E7D79', '#383735', '#171716'],
            ['#8E8D89', '#42413F', '#1A1A18'],
            ['#73726E', '#2E2D2B', '#141412'],
            ['#858480', '#3C3B39', '#181816'],
          ]
        : [
            ['#DFC8A6', '#A6896A', '#2C3330'],
            ['#D4C4B4', '#9A8879', '#8A3022'],
            ['#C7D4CC', '#7F968A', '#262B28'],
            ['#E3BE9E', '#B57D59', '#302A26'],
          ];

    const insetX = variant === 'noir' ? 18 : 14;
    const fw = canvas.width - insetX * 2;
    const fh = 114;
    for (let i = 0; i < 4; i++) {
      drawPortraitFrame(insetX, 16 + i * (fh + 10), fw, fh, palettes[i], i);
    }

    ctx.fillStyle = variant === 'noir' ? '#E89B3C' : '#181816';
    ctx.font = '600 11px "IBM Plex Mono", monospace';
    ctx.fillText('PHOTOBOOTH STUDIO', insetX, 558);
    ctx.fillStyle = variant === 'noir' ? '#9A958B' : '#6B675E';
    ctx.font = '400 10px "IBM Plex Mono", monospace';
    ctx.fillText(variant === 'noir' ? 'NOIR-400 // 35MM' : 'DISP-98 // 1×4', insetX, 576);
  }

  return canvas.toDataURL('image/png');
}

/** Format today's date in authentic archival strip stamp format (e.g. "07 DEC 2026") */
export function formatArchivalDate(date = new Date()): string {
  const months = [
    'JAN',
    'FEB',
    'MAR',
    'APR',
    'MAY',
    'JUN',
    'JUL',
    'AUG',
    'SEP',
    'OCT',
    'NOV',
    'DEC',
  ];
  const dd = String(date.getDate()).padStart(2, '0');
  const mmm = months[date.getMonth()];
  const yyyy = date.getFullYear();
  return `${dd} ${mmm} ${yyyy}`;
}

export function getTemplateShotCount(templateId: StripTemplateId): number {
  return STRIP_TEMPLATE_MAP[templateId]?.shotCount ?? 4;
}
