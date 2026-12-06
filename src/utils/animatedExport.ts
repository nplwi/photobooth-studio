import { GIFEncoder, applyPalette, quantize } from 'gifenc';
import type { CapturedShot, StripConfig } from '../types';
import { loadImage, renderPhotoStripCanvas } from './stripRenderer';

/**
 * Generates an animated Live Strip GIF by stepping through the 1.5s pre-shutter
 * motion buffer captured for each photo slot and encoding with `gifenc`.
 */
export async function exportLiveStripGif(
  shots: Array<CapturedShot | null>,
  config: StripConfig,
  onProgress?: (pct: number) => void
): Promise<Blob> {
  // Determine common frame count (typically 10-14 frames)
  const maxFrames = shots.reduce(
    (max, s) => Math.max(max, s?.motionFrames?.length ?? 0),
    0
  );
  const frameCount = Math.max(1, Math.min(12, maxFrames));

  // Preload motion frames per slot so rendering stays brisk
  const preloadedPerFrame: Array<Array<HTMLImageElement | null>> = [];
  for (let f = 0; f < frameCount; f++) {
    const slotImgs = await Promise.all(
      shots.map(async (shot) => {
        if (!shot) return null;
        const src =
          shot.motionFrames.length > 0
            ? shot.motionFrames[
                Math.floor((f / frameCount) * shot.motionFrames.length) %
                  shot.motionFrames.length
              ]
            : shot.rawDataUrl;
        try {
          return await loadImage(src);
        } catch {
          return null;
        }
      })
    );
    preloadedPerFrame.push(slotImgs);
    onProgress?.(Math.round(((f + 1) / frameCount) * 35));
  }

  const gif = GIFEncoder();
  const scale = 0.52; // Crisp & fast GIF resolution

  for (let f = 0; f < frameCount; f++) {
    const canvas = await renderPhotoStripCanvas(shots, config, {
      scale,
      motionFrameIndex: f,
      preloadedImages: preloadedPerFrame[f],
    });
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) continue;

    const { data, width, height } = ctx.getImageData(
      0,
      0,
      canvas.width,
      canvas.height
    );
    const palette = quantize(data, 192);
    const index = applyPalette(data, palette);

    gif.writeFrame(index, width, height, {
      palette,
      delay: 125, // ~8 fps tactile super-8 cadence
    });

    onProgress?.(35 + Math.round(((f + 1) / frameCount) * 65));
    // Yield to browser paint loop
    await new Promise((r) => setTimeout(r, 0));
  }

  gif.finish();
  const bytes = gif.bytes();
  return new Blob([new Uint8Array(bytes)], { type: 'image/gif' });
}

/**
 * Generates an animated Live Strip WebM video using HTML5 Canvas + MediaRecorder.
 */
export async function exportLiveStripWebM(
  shots: Array<CapturedShot | null>,
  config: StripConfig,
  onProgress?: (pct: number) => void
): Promise<Blob> {
  if (typeof MediaRecorder === 'undefined') {
    throw new Error('MediaRecorder is not supported in this browser.');
  }

  const maxFrames = shots.reduce(
    (max, s) => Math.max(max, s?.motionFrames?.length ?? 0),
    0
  );
  const frameCount = Math.max(1, Math.min(14, maxFrames));

  const renderedFrames: HTMLCanvasElement[] = [];
  for (let f = 0; f < frameCount; f++) {
    const frameCanvas = await renderPhotoStripCanvas(shots, config, {
      scale: 0.65,
      motionFrameIndex: f,
    });
    renderedFrames.push(frameCanvas);
    onProgress?.(Math.round(((f + 1) / frameCount) * 55));
  }

  const outCanvas = document.createElement('canvas');
  outCanvas.width = renderedFrames[0].width;
  outCanvas.height = renderedFrames[0].height;
  const outCtx = outCanvas.getContext('2d')!;

  const stream = outCanvas.captureStream(12);
  const mimeType = MediaRecorder.isTypeSupported('video/webm;codecs=vp9')
    ? 'video/webm;codecs=vp9'
    : 'video/webm';

  const chunks: BlobPart[] = [];
  const recorder = new MediaRecorder(stream, {
    mimeType,
    videoBitsPerSecond: 3_000_000,
  });

  const done = new Promise<Blob>((resolve) => {
    recorder.ondataavailable = (ev) => {
      if (ev.data.size > 0) chunks.push(ev.data);
    };
    recorder.onstop = () => {
      resolve(new Blob(chunks, { type: mimeType }));
    };
  });

  recorder.start();

  // Play 2 seamless loops (~3.2 seconds total)
  const totalLoops = 2;
  const totalSteps = frameCount * totalLoops;
  let step = 0;

  for (let loop = 0; loop < totalLoops; loop++) {
    for (let f = 0; f < frameCount; f++) {
      outCtx.drawImage(renderedFrames[f], 0, 0);
      step++;
      onProgress?.(55 + Math.round((step / totalSteps) * 45));
      await new Promise((r) => setTimeout(r, 120));
    }
  }

  recorder.stop();
  return done;
}
