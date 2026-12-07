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

/** Paint each of the 15 tactile physical frame substrates */
function paintFrameSubstrate(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  frameStyle: FrameStyleId,
  shotCount: number
) {
  const spec = FRAME_STYLE_MAP[frameStyle];
  ctx.fillStyle = spec.backgroundHex;
  ctx.fillRect(0, 0, w, h);

  if (frameStyle === 'white-matte') {
    ctx.fillStyle = 'rgba(130, 122, 108, 0.035)';
    for (let i = 0; i < 650; i++) {
      const px = (i * 197) % w;
      const py = (i * 353) % h;
      ctx.fillRect(px, py, 2, 2);
    }
  } else if (frameStyle === 'darkroom-black') {
    ctx.strokeStyle = 'rgba(245, 242, 235, 0.1)';
    ctx.lineWidth = 2;
    ctx.strokeRect(14, 14, w - 28, h - 28);
  } else if (frameStyle === 'vintage-paper') {
    const grad = ctx.createRadialGradient(w * 0.5, h * 0.45, w * 0.1, w * 0.5, h * 0.5, h * 0.72);
    grad.addColorStop(0, 'rgba(255, 248, 232, 0.25)');
    grad.addColorStop(0.75, 'rgba(196, 174, 134, 0.18)');
    grad.addColorStop(1, 'rgba(132, 105, 68, 0.34)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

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
    ctx.fillStyle = 'rgba(104, 82, 54, 0.14)';
    for (let i = 0; i < 420; i++) {
      const fx = (i * 263 + 19) % w;
      const fy = (i * 449 + 37) % h;
      ctx.fillRect(fx, fy, (i % 4) + 1, 1);
    }
    ctx.restore();
  } else if (frameStyle === 'film-35mm') {
    ctx.save();
    const holeW = 16;
    const holeH = 24;
    const pitch = 46;
    ctx.fillStyle = '#F5F2EB';
    for (let y = 22; y < h - 24; y += pitch) {
      roundRectPath(ctx, 11, y, holeW, holeH, 4);
      ctx.fill();
      roundRectPath(ctx, w - 11 - holeW, y, holeW, holeH, 4);
      ctx.fill();
    }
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
    const cell = 32;
    ctx.fillStyle = 'rgba(201, 74, 56, 0.11)';
    for (let x = 0; x < w; x += cell * 2) {
      ctx.fillRect(x, 0, cell, h);
    }
    for (let y = 0; y < h; y += cell * 2) {
      ctx.fillRect(0, y, w, cell);
    }
    ctx.strokeStyle = 'rgba(139, 38, 26, 0.22)';
    ctx.lineWidth = 2;
    ctx.strokeRect(14, 14, w - 28, h - 28);
  } else if (frameStyle === 'thermal-receipt') {
    ctx.save();
    // Subtle thermal roller lines
    ctx.fillStyle = 'rgba(24, 24, 22, 0.025)';
    for (let y = 24; y < h - 24; y += 6) {
      ctx.fillRect(0, y, w, 1);
    }
    // Serrated zigzag sawtooth cut edges at top & bottom
    const toothW = 14;
    const toothH = 8;
    ctx.fillStyle = '#D6D1C4';
    // Top serrated edge
    ctx.beginPath();
    ctx.moveTo(0, 0);
    for (let x = 0; x <= w; x += toothW) {
      ctx.lineTo(x + toothW * 0.5, toothH);
      ctx.lineTo(x + toothW, 0);
    }
    ctx.closePath();
    ctx.fill();
    // Bottom serrated edge
    ctx.beginPath();
    ctx.moveTo(0, h);
    for (let x = 0; x <= w; x += toothW) {
      ctx.lineTo(x + toothW * 0.5, h - toothH);
      ctx.lineTo(x + toothW, h);
    }
    ctx.closePath();
    ctx.fill();

    // Dot-matrix monospace receipt header
    ctx.fillStyle = '#1D1D1B';
    ctx.font = '600 13px "IBM Plex Mono", monospace';
    ctx.textAlign = 'left';
    ctx.fillText('ITEM: PHOTO_SESSION_01', 40, 28);
    ctx.textAlign = 'right';
    ctx.fillText(`QTY: ${shotCount}X`, w - 40, 28);
    ctx.restore();
  } else if (frameStyle === 'blueprint-cyanotype') {
    ctx.save();
    // Minor architectural grid
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.08)';
    ctx.lineWidth = 1;
    for (let x = 0; x < w; x += 20) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, h);
      ctx.stroke();
    }
    for (let y = 0; y < h; y += 20) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(w, y);
      ctx.stroke();
    }
    // Major architectural grid
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.17)';
    ctx.lineWidth = 1.2;
    for (let x = 0; x < w; x += 80) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, h);
      ctx.stroke();
    }
    for (let y = 0; y < h; y += 80) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(w, y);
      ctx.stroke();
    }
    // Outer engineering border & scale markings
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.48)';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(14, 14, w - 28, h - 28);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.65)';
    ctx.font = '500 10px "IBM Plex Mono", monospace';
    ctx.textAlign = 'left';
    ctx.fillText('SCALE 1:1 // CYANOTYPE DWG-04', 24, 30);
    ctx.textAlign = 'right';
    ctx.fillText(`${w}×${h}MM`, w - 24, 30);
    ctx.restore();
  } else if (frameStyle === 'kraft-cardboard') {
    ctx.save();
    // Subtle warm vignette
    const grad = ctx.createRadialGradient(w * 0.5, h * 0.5, w * 0.1, w * 0.5, h * 0.5, h * 0.72);
    grad.addColorStop(0, 'rgba(255, 238, 215, 0.1)');
    grad.addColorStop(1, 'rgba(72, 48, 28, 0.18)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    // Organic recycled wood-fiber flecks
    for (let i = 0; i < 950; i++) {
      const fx = (i * 313 + 29) % w;
      const fy = (i * 521 + 47) % h;
      const len = 3 + (i % 7);
      const ang = ((i * 73) % 360) * (Math.PI / 180);
      ctx.strokeStyle =
        i % 3 === 0
          ? 'rgba(72, 48, 28, 0.22)'
          : i % 3 === 1
          ? 'rgba(140, 109, 80, 0.25)'
          : 'rgba(232, 208, 180, 0.18)';
      ctx.lineWidth = i % 5 === 0 ? 1.5 : 1;
      ctx.beginPath();
      ctx.moveTo(fx, fy);
      ctx.lineTo(fx + Math.cos(ang) * len, fy + Math.sin(ang) * len);
      ctx.stroke();
    }
    ctx.restore();
  } else if (frameStyle === 'vintage-newsprint') {
    ctx.save();
    // Subtle halftone dot texture
    ctx.fillStyle = 'rgba(40, 36, 30, 0.055)';
    for (let y = 6; y < h; y += 8) {
      const offset = (y / 8) % 2 === 0 ? 0 : 4;
      for (let x = offset; x < w; x += 8) {
        ctx.fillRect(x, y, 1.5, 1.5);
      }
    }
    // Broadsheet header rule
    ctx.fillStyle = '#1F1D19';
    ctx.font = '700 12px "IBM Plex Mono", monospace';
    ctx.textAlign = 'center';
    ctx.fillText('THE DAILY BOOTH — EDITION NO. 26', w * 0.5, 26);
    ctx.strokeStyle = '#1F1D19';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(32, 33);
    ctx.lineTo(w - 32, 33);
    ctx.stroke();
    ctx.lineWidth = 0.8;
    ctx.beginPath();
    ctx.moveTo(32, 36);
    ctx.lineTo(w - 32, 36);
    ctx.stroke();
    ctx.restore();
  } else if (frameStyle === 'film-120-medium') {
    ctx.save();
    // Warm amber/orange 120mm edge stripes
    ctx.fillStyle = '#E07A22';
    ctx.fillRect(6, 0, 3, h);
    ctx.fillRect(w - 9, 0, 3, h);

    // KODAK PORTRA 400 // SAFETY FILM edge markings
    ctx.fillStyle = '#E07A22';
    ctx.font = '600 10px "IBM Plex Mono", monospace';
    ctx.textAlign = 'center';
    for (let i = 0; i < 3; i++) {
      const my = Math.round(((i + 0.5) / 3) * (h - 180)) + 60;
      ctx.save();
      ctx.translate(22, my);
      ctx.rotate(-Math.PI / 2);
      ctx.fillText('KODAK PORTRA 400 // SAFETY FILM', 0, 0);
      ctx.restore();
      ctx.save();
      ctx.translate(w - 22, my);
      ctx.rotate(Math.PI / 2);
      ctx.fillText('120 MEDIUM FORMAT // 6×4.5', 0, 0);
      ctx.restore();
    }
    ctx.restore();
  } else if (frameStyle === 'composition-notebook') {
    ctx.save();
    // Iconic black & white marbled composition speckles
    ctx.fillStyle = '#1A1A1A';
    ctx.fillRect(0, 0, w, h);
    let seed = 4242;
    for (let i = 0; i < 3400; i++) {
      seed = (seed * 1664525 + 1013904223) | 0;
      const rx = ((seed >>> 16) & 0xffff) / 65535;
      seed = (seed * 1664525 + 1013904223) | 0;
      const ry = ((seed >>> 16) & 0xffff) / 65535;
      const px = rx * w;
      const py = ry * h;
      const r1 = 3 + (i % 10);
      const r2 = 2 + ((i * 3) % 7);
      ctx.fillStyle = i % 5 === 0 ? '#E4E2DC' : '#F4F3EF';
      ctx.beginPath();
      ctx.ellipse(px, py, r1, r2, (i % 6) * 0.5, 0, Math.PI * 2);
      ctx.fill();
    }
    // Classic black spine tape down left edge
    ctx.fillStyle = '#141414';
    ctx.fillRect(0, 0, 18, h);
    ctx.restore();
  } else if (frameStyle === 'botanical-pressed') {
    ctx.save();
    // Handmade cotton rag speckles
    ctx.fillStyle = 'rgba(110, 102, 86, 0.14)';
    for (let i = 0; i < 500; i++) {
      const fx = (i * 233 + 17) % w;
      const fy = (i * 389 + 41) % h;
      ctx.fillRect(fx, fy, (i % 3) + 1, 1);
    }

    // Minimalist pressed fern leaves & tiny wildflowers tucked into outer corners
    const drawFern = (ox: number, oy: number, angle: number, scale: number) => {
      ctx.save();
      ctx.translate(ox, oy);
      ctx.rotate(angle);
      ctx.scale(scale, scale);
      ctx.strokeStyle = 'rgba(72, 96, 66, 0.65)';
      ctx.fillStyle = 'rgba(94, 120, 88, 0.42)';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.quadraticCurveTo(10, -45, 4, -95);
      ctx.stroke();
      for (let s = 1; s <= 7; s++) {
        const y = -s * 12;
        const leafLen = (8 - s) * 2.4;
        ctx.beginPath();
        ctx.ellipse(-leafLen * 0.5, y, leafLen * 0.6, 3.2, -0.45, 0, Math.PI * 2);
        ctx.ellipse(leafLen * 0.5 + 3, y - 3, leafLen * 0.6, 3.2, 0.45, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    };

    const drawFlower = (ox: number, oy: number, r: number, petalColor: string) => {
      ctx.save();
      ctx.translate(ox, oy);
      ctx.fillStyle = petalColor;
      for (let p = 0; p < 5; p++) {
        const a = (p / 5) * Math.PI * 2;
        ctx.beginPath();
        ctx.ellipse(Math.cos(a) * r, Math.sin(a) * r, r * 0.72, r * 0.42, a, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.fillStyle = '#C9983A';
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.45, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    };

    drawFern(26, 130, 0.42, 0.95);
    drawFern(w - 24, h * 0.35, -2.6, 0.85);
    drawFern(24, h - 180, 0.5, 0.8);
    drawFlower(w - 28, 34, 8, 'rgba(212, 136, 128, 0.72)');
    drawFlower(28, h - 32, 7, 'rgba(196, 152, 118, 0.72)');
    drawFlower(w - 26, h - 48, 6.5, 'rgba(138, 162, 184, 0.68)');
    ctx.restore();
  } else if (frameStyle === 'checkerboard-diner') {
    ctx.save();
    const cell = 24;
    for (let y = 0; y < h; y += cell) {
      for (let x = 0; x < w; x += cell) {
        const isDark = ((x / cell) + (y / cell)) % 2 === 0;
        ctx.fillStyle = isDark ? '#1C1C1C' : '#F2EFE9';
        ctx.fillRect(x, y, cell, cell);
      }
    }
    ctx.restore();
  } else if (frameStyle === 'graph-engineering-pad') {
    ctx.save();
    // Fine teal/green millimeter grid lines
    ctx.strokeStyle = 'rgba(46, 125, 91, 0.22)';
    ctx.lineWidth = 1;
    for (let x = 0; x < w; x += 20) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, h);
      ctx.stroke();
    }
    for (let y = 0; y < h; y += 20) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(w, y);
      ctx.stroke();
    }
    // Classic double red vertical margin line down left side
    ctx.strokeStyle = 'rgba(217, 56, 30, 0.45)';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(28, 0);
    ctx.lineTo(28, h);
    ctx.moveTo(33, 0);
    ctx.lineTo(33, h);
    ctx.stroke();
    ctx.restore();
  } else if (frameStyle === 'silver-gelatin') {
    ctx.save();
    // Subtle silver-halide edge fogging
    const fogTop = ctx.createLinearGradient(0, 0, 0, 120);
    fogTop.addColorStop(0, 'rgba(220, 218, 210, 0.12)');
    fogTop.addColorStop(1, 'rgba(17, 17, 16, 0)');
    ctx.fillStyle = fogTop;
    ctx.fillRect(0, 0, w, 120);

    const fogBottom = ctx.createLinearGradient(0, h - 140, 0, h);
    fogBottom.addColorStop(0, 'rgba(17, 17, 16, 0)');
    fogBottom.addColorStop(1, 'rgba(210, 208, 200, 0.1)');
    ctx.fillStyle = fogBottom;
    ctx.fillRect(0, h - 140, w, 140);
    ctx.restore();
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
  paintFrameSubstrate(
    ctx,
    template.canvasWidth,
    template.canvasHeight,
    config.frameStyle,
    template.shotCount
  );

  // Offscreen slot filter canvas (reused per slot)
  const slotCanvas = document.createElement('canvas');
  const slotCtx = slotCanvas.getContext('2d', { willReadFrequently: true });

  const isDarkSlotFallback =
    config.frameStyle === 'darkroom-black' ||
    config.frameStyle === 'film-35mm' ||
    config.frameStyle === 'film-120-medium' ||
    config.frameStyle === 'silver-gelatin' ||
    config.frameStyle === 'blueprint-cyanotype';

  // 2. Render each photo slot
  for (let i = 0; i < template.slots.length; i++) {
    const slot = template.slots[i];
    const shot = shots[i] ?? null;

    // Slight horizontal inset when 35mm sprocket rails or 120mm edge markings are active
    const insetX =
      config.frameStyle === 'film-35mm' || config.frameStyle === 'film-120-medium'
        ? 14
        : 0;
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
      ctx.fillStyle = isDarkSlotFallback ? '#1F1E1C' : '#E8E3D8';
      ctx.fillRect(sx, sy, sw, sh);

      ctx.fillStyle = frameSpec.mutedTextColor;
      ctx.font = '500 18px "IBM Plex Mono", monospace';
      ctx.textAlign = 'center';
      ctx.fillText(`FRAME 0${i + 1}`, sx + sw * 0.5, sy + sh * 0.5 + 6);
    }

    // Per-substrate slot border & registration details
    if (config.frameStyle === 'vintage-newsprint') {
      ctx.strokeStyle = '#1F1D19';
      ctx.lineWidth = 1.5;
      ctx.strokeRect(sx, sy, sw, sh);
      ctx.lineWidth = 0.8;
      ctx.strokeRect(sx - 4, sy - 4, sw + 8, sh + 8);
    } else if (config.frameStyle === 'checkerboard-diner') {
      ctx.strokeStyle = '#D9381E';
      ctx.lineWidth = 3.5;
      ctx.strokeRect(sx, sy, sw, sh);
    } else if (config.frameStyle === 'kraft-cardboard') {
      ctx.strokeStyle = '#705238';
      ctx.lineWidth = 2.5;
      ctx.strokeRect(sx, sy, sw, sh);
      ctx.strokeStyle = 'rgba(255, 240, 220, 0.25)';
      ctx.lineWidth = 1;
      ctx.strokeRect(sx + 2, sy + 2, sw - 4, sh - 4);
    } else if (config.frameStyle === 'silver-gelatin') {
      // Hand-brushed deckled emulsion border strokes around photo slot
      ctx.save();
      ctx.strokeStyle = 'rgba(232, 228, 220, 0.72)';
      for (let pass = 0; pass < 3; pass++) {
        ctx.lineWidth = pass === 0 ? 3.5 : 1.5;
        ctx.beginPath();
        const pad = pass * 2;
        const steps = 18;
        // Top brushed edge
        for (let s = 0; s <= steps; s++) {
          const px = sx - pad + (s / steps) * (sw + pad * 2);
          const jitter = Math.sin((s + i + pass) * 2.7) * 2.5;
          if (s === 0) ctx.moveTo(px, sy - pad + jitter);
          else ctx.lineTo(px, sy - pad + jitter);
        }
        // Right brushed edge
        for (let s = 0; s <= steps; s++) {
          const py = sy - pad + (s / steps) * (sh + pad * 2);
          const jitter = Math.cos((s + i + pass) * 3.1) * 2.5;
          ctx.lineTo(sx + sw + pad + jitter, py);
        }
        // Bottom brushed edge
        for (let s = steps; s >= 0; s--) {
          const px = sx - pad + (s / steps) * (sw + pad * 2);
          const jitter = Math.sin((s + i * 2 + pass) * 2.3) * 2.5;
          ctx.lineTo(px, sy + sh + pad + jitter);
        }
        // Left brushed edge
        for (let s = steps; s >= 0; s--) {
          const py = sy - pad + (s / steps) * (sh + pad * 2);
          const jitter = Math.cos((s + i * 2 + pass) * 2.9) * 2.5;
          ctx.lineTo(sx - pad + jitter, py);
        }
        ctx.closePath();
        ctx.stroke();
      }
      ctx.restore();
    } else {
      ctx.strokeStyle = frameSpec.slotBorderColor;
      ctx.lineWidth = 1.5;
      ctx.strokeRect(sx, sy, sw, sh);
    }

    // Blueprint cyanotype corner crosshair (+) registration marks
    if (config.frameStyle === 'blueprint-cyanotype') {
      ctx.save();
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.85)';
      ctx.lineWidth = 1.2;
      const cs = 7;
      const corners = [
        [sx, sy],
        [sx + sw, sy],
        [sx, sy + sh],
        [sx + sw, sy + sh],
      ];
      for (const [cx, cy] of corners) {
        ctx.beginPath();
        ctx.moveTo(cx - cs, cy);
        ctx.lineTo(cx + cs, cy);
        ctx.moveTo(cx, cy - cs);
        ctx.lineTo(cx, cy + cs);
        ctx.stroke();
      }
      ctx.restore();
    }

    // 120 Medium Format sequential frame numbers + directional arrows
    if (config.frameStyle === 'film-120-medium') {
      ctx.save();
      ctx.fillStyle = '#E07A22';
      ctx.font = '700 12px "IBM Plex Mono", monospace';
      ctx.textAlign = 'left';
      ctx.fillText(`▸ ${i + 1}`, sx + 4, sy - 6);
      ctx.textAlign = 'right';
      ctx.fillText(`${i + 1}A`, sx + sw - 4, sy - 6);
      ctx.restore();
    }

    // Contact sheet film frame numbers (e.g. "01A", "02A"...)
    if (config.templateId === 'contact-2x3' && config.frameStyle !== 'film-120-medium') {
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
  const fInset =
    config.frameStyle === 'film-35mm' || config.frameStyle === 'film-120-medium'
      ? 14
      : 0;
  const fx = footer.x + fInset;
  const fw = footer.width - fInset * 2;

  // Footer surface plaques / boxes for specific substrates
  if (config.frameStyle === 'gingham-grid') {
    ctx.fillStyle = 'rgba(250, 246, 239, 0.92)';
    ctx.fillRect(fx, footer.y + 8, fw, footer.height - 16);
    ctx.strokeStyle = 'rgba(139, 38, 26, 0.25)';
    ctx.lineWidth = 1.2;
    ctx.strokeRect(fx, footer.y + 8, fw, footer.height - 16);
  } else if (config.frameStyle === 'composition-notebook') {
    // Clean white rectangular ruled label box
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(fx, footer.y + 8, fw, footer.height - 16);
    ctx.strokeStyle = '#1A1A1A';
    ctx.lineWidth = 2;
    ctx.strokeRect(fx, footer.y + 8, fw, footer.height - 16);
    // Horizontal ruled writing lines inside label box
    ctx.strokeStyle = 'rgba(72, 130, 180, 0.26)';
    ctx.lineWidth = 1;
    for (let ly = footer.y + 38; ly < footer.y + footer.height - 32; ly += 24) {
      ctx.beginPath();
      ctx.moveTo(fx + 14, ly);
      ctx.lineTo(fx + fw - 14, ly);
      ctx.stroke();
    }
  } else if (config.frameStyle === 'checkerboard-diner') {
    // Solid ivory label plaque with bold crimson & black trim
    ctx.fillStyle = '#F2EFE9';
    ctx.fillRect(fx, footer.y + 8, fw, footer.height - 16);
    ctx.strokeStyle = '#1C1C1C';
    ctx.lineWidth = 2.5;
    ctx.strokeRect(fx, footer.y + 8, fw, footer.height - 16);
    ctx.strokeStyle = '#D9381E';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(fx + 4, footer.y + 12, fw - 8, footer.height - 24);
  } else if (config.frameStyle === 'kraft-cardboard') {
    // Distressed dark-ink rubber stamp border box
    ctx.save();
    ctx.strokeStyle = 'rgba(36, 25, 17, 0.72)';
    ctx.lineWidth = 2;
    ctx.setLineDash([12, 3, 6, 2]);
    ctx.strokeRect(fx + 4, footer.y + 12, fw - 8, footer.height - 20);
    ctx.restore();
  }

  // Thin editorial divider rule at top of footer (or dashed receipt divider)
  if (config.frameStyle === 'thermal-receipt') {
    ctx.save();
    ctx.strokeStyle = '#1D1D1B';
    ctx.lineWidth = 1.5;
    ctx.setLineDash([6, 5]);
    ctx.beginPath();
    ctx.moveTo(fx, footer.y + 10);
    ctx.lineTo(fx + fw, footer.y + 10);
    ctx.stroke();
    ctx.restore();
  } else {
    ctx.strokeStyle = frameSpec.slotBorderColor;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(fx, footer.y + 12);
    ctx.lineTo(fx + fw, footer.y + 12);
    ctx.stroke();
  }

  // Custom event caption (centered)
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
    ctx.rect(fx, footer.y + 14, fw, footer.height - 64);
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
        const py = footer.y + 16 + pt.y * (footer.height - 66);
        if (idx === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      });
      ctx.stroke();
    }
    ctx.restore();
  }

  // Thermal Receipt procedural vertical barcode at the bottom
  if (config.frameStyle === 'thermal-receipt') {
    const bcWidth = Math.min(260, fw * 0.56);
    const bcX = fx + (fw - bcWidth) * 0.5;
    const bcY = footer.y + footer.height - 76;
    const bcH = 26;
    ctx.fillStyle = '#1D1D1B';
    let curX = bcX;
    let bIdx = 0;
    while (curX < bcX + bcWidth) {
      const barW = ((bIdx * 7 + 3) % 4) + 1;
      const gapW = ((bIdx * 5 + 2) % 3) + 1.5;
      if (curX + barW <= bcX + bcWidth) {
        ctx.fillRect(curX, bcY, barW, bcH);
      }
      curX += barW + gapW;
      bIdx++;
    }
  }

  // Bottom stamp row: Footer imprint ("PHOTOBOOTH STUDIO") + Date Stamp + Film Code
  const bottomY = footer.y + footer.height - 24;
  ctx.fillStyle = frameSpec.textColor;
  ctx.font = '600 17px "IBM Plex Mono", monospace';
  ctx.textAlign = 'left';
  ctx.fillText(
    (config.footerImprint || 'PHOTOBOOTH STUDIO').toUpperCase(),
    fx + 10,
    bottomY
  );

  if (config.showDateStamp) {
    ctx.fillStyle = frameSpec.mutedTextColor;
    ctx.font = '500 16px "IBM Plex Mono", monospace';
    ctx.textAlign = 'right';
    ctx.fillText(config.dateText, fx + fw - 10, bottomY);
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
    fx + 10,
    bottomY + 16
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
