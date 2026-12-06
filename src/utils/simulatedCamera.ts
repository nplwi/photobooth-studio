import type { NormalizedLandmark } from '@mediapipe/tasks-vision';
import type { TrackedFace } from './faceTracker';

/**
 * Renders an expressive, tactile studio portrait onto a canvas when no physical camera
 * is connected or camera permission is denied, and returns live MediaPipe-compatible
 * 468-point face landmarks + blendshapes so every AR effect, filter, and motion buffer
 * works seamlessly.
 */
export function renderSimulatedCameraFrame(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  timeMs: number,
  expressionOverride?: 'auto' | 'smile' | 'surprised'
): TrackedFace[] {
  const t = timeMs * 0.001;

  // Natural head bob, roll, and expression cycle
  const swayX = Math.sin(t * 0.85) * width * 0.022;
  const swayY = Math.cos(t * 1.1) * height * 0.012;
  const headRoll = Math.sin(t * 0.7) * 0.075;

  const autoSmile = Math.max(0, Math.sin(t * 0.9) * 0.65 + 0.25);
  const autoJaw = Math.max(0, Math.sin(t * 0.65 - 1.4) * 0.9 - 0.35);

  const smile =
    expressionOverride === 'smile'
      ? 0.85
      : expressionOverride === 'surprised'
      ? 0.12
      : autoSmile;
  const jawOpen =
    expressionOverride === 'surprised'
      ? 0.72
      : expressionOverride === 'smile'
      ? 0.12
      : autoJaw;
  const blink = Math.sin(t * 2.7) > 0.96 ? 1 : 0;

  // Studio backdrop (warm editorial seamless paper sweep)
  const bg = ctx.createRadialGradient(
    width * 0.5,
    height * 0.42,
    width * 0.08,
    width * 0.5,
    height * 0.5,
    width * 0.75
  );
  bg.addColorStop(0, '#E7E0D3');
  bg.addColorStop(0.65, '#CBC2B1');
  bg.addColorStop(1, '#9E9484');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, width, height);

  // Subtle studio backdrop curtain lines
  ctx.strokeStyle = 'rgba(24, 24, 22, 0.05)';
  ctx.lineWidth = 1;
  for (let x = 0; x < width; x += Math.max(36, Math.round(width / 16))) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, height);
    ctx.stroke();
  }

  const cx = width * 0.5 + swayX;
  const cy = height * 0.48 + swayY;
  const faceR = Math.min(width, height) * 0.21;

  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(headRoll);

  // Shoulders & studio chore jacket
  ctx.fillStyle = '#2B302E';
  ctx.beginPath();
  ctx.ellipse(0, faceR * 1.92, faceR * 1.7, faceR * 0.95, 0, Math.PI, Math.PI * 2);
  ctx.fill();
  // Cream crew tee collar
  ctx.fillStyle = '#EFECE4';
  ctx.beginPath();
  ctx.ellipse(0, faceR * 1.16, faceR * 0.46, faceR * 0.26, 0, 0, Math.PI);
  ctx.fill();

  // Neck
  ctx.fillStyle = '#D9AB8E';
  ctx.fillRect(-faceR * 0.26, faceR * 0.72, faceR * 0.52, faceR * 0.48);

  // Hair back silhouette
  ctx.fillStyle = '#25211E';
  ctx.beginPath();
  ctx.ellipse(0, -faceR * 0.14, faceR * 1.06, faceR * 1.14, 0, 0, Math.PI * 2);
  ctx.fill();

  // Ears
  ctx.fillStyle = '#DFB295';
  ctx.beginPath();
  ctx.ellipse(-faceR * 0.84, faceR * 0.04, faceR * 0.14, faceR * 0.22, 0, 0, Math.PI * 2);
  ctx.ellipse(faceR * 0.84, faceR * 0.04, faceR * 0.14, faceR * 0.22, 0, 0, Math.PI * 2);
  ctx.fill();

  // Face oval
  const skinGrad = ctx.createRadialGradient(
    -faceR * 0.18,
    -faceR * 0.22,
    faceR * 0.1,
    0,
    0,
    faceR * 1.1
  );
  skinGrad.addColorStop(0, '#F2CCB1');
  skinGrad.addColorStop(0.75, '#E4B697');
  skinGrad.addColorStop(1, '#CCA083');
  ctx.fillStyle = skinGrad;
  ctx.beginPath();
  ctx.ellipse(0, 0, faceR * 0.84, faceR * 1.02, 0, 0, Math.PI * 2);
  ctx.fill();

  // Front hair bangs
  ctx.fillStyle = '#25211E';
  ctx.beginPath();
  ctx.moveTo(-faceR * 0.88, -faceR * 0.22);
  ctx.quadraticCurveTo(-faceR * 0.6, -faceR * 1.14, 0, -faceR * 1.08);
  ctx.quadraticCurveTo(faceR * 0.64, -faceR * 1.12, faceR * 0.88, -faceR * 0.18);
  ctx.quadraticCurveTo(faceR * 0.48, -faceR * 0.66, 0, -faceR * 0.62);
  ctx.quadraticCurveTo(-faceR * 0.46, -faceR * 0.64, -faceR * 0.88, -faceR * 0.22);
  ctx.closePath();
  ctx.fill();

  // Eyebrows
  const eyeY = -faceR * 0.06;
  const eyeX = faceR * 0.34;
  ctx.strokeStyle = '#2A231E';
  ctx.lineWidth = Math.max(2.5, faceR * 0.055);
  ctx.lineCap = 'round';
  const browLift = jawOpen * faceR * 0.08;
  ctx.beginPath();
  ctx.moveTo(-eyeX - faceR * 0.15, eyeY - faceR * 0.2 - browLift);
  ctx.quadraticCurveTo(-eyeX, eyeY - faceR * 0.25 - browLift, -eyeX + faceR * 0.15, eyeY - faceR * 0.19 - browLift);
  ctx.moveTo(eyeX - faceR * 0.15, eyeY - faceR * 0.19 - browLift);
  ctx.quadraticCurveTo(eyeX, eyeY - faceR * 0.25 - browLift, eyeX + faceR * 0.15, eyeY - faceR * 0.2 - browLift);
  ctx.stroke();

  // Eyes
  for (const side of [-1, 1] as const) {
    const ex = side * eyeX;
    if (blink > 0.5) {
      ctx.strokeStyle = '#231F1D';
      ctx.lineWidth = Math.max(2, faceR * 0.035);
      ctx.beginPath();
      ctx.moveTo(ex - faceR * 0.13, eyeY);
      ctx.quadraticCurveTo(ex, eyeY + faceR * 0.04, ex + faceR * 0.13, eyeY);
      ctx.stroke();
    } else {
      ctx.fillStyle = '#FAF8F5';
      ctx.beginPath();
      ctx.ellipse(ex, eyeY, faceR * 0.14, faceR * 0.09, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#261E19';
      ctx.beginPath();
      ctx.arc(ex, eyeY, faceR * 0.072, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#FFFFFF';
      ctx.beginPath();
      ctx.arc(ex - faceR * 0.025, eyeY - faceR * 0.025, faceR * 0.024, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Nose
  ctx.strokeStyle = 'rgba(145, 98, 72, 0.55)';
  ctx.lineWidth = Math.max(1.8, faceR * 0.028);
  ctx.beginPath();
  ctx.moveTo(0, eyeY + faceR * 0.06);
  ctx.lineTo(-faceR * 0.04, faceR * 0.26);
  ctx.quadraticCurveTo(0, faceR * 0.31, faceR * 0.08, faceR * 0.26);
  ctx.stroke();

  // Mouth (reacts to smile & jawOpen)
  const mouthY = faceR * 0.52;
  const mouthW = faceR * (0.28 + smile * 0.1);
  const openH = faceR * (0.04 + jawOpen * 0.22);

  if (jawOpen > 0.2) {
    ctx.fillStyle = '#521B1D';
    ctx.beginPath();
    ctx.ellipse(0, mouthY + openH * 0.25, mouthW * 0.72, openH, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#C96F66';
    ctx.lineWidth = Math.max(2, faceR * 0.04);
    ctx.stroke();
  } else {
    ctx.strokeStyle = '#B85F58';
    ctx.lineWidth = Math.max(2.5, faceR * 0.048);
    ctx.beginPath();
    ctx.moveTo(-mouthW, mouthY);
    ctx.quadraticCurveTo(0, mouthY + smile * faceR * 0.2, mouthW, mouthY);
    ctx.stroke();
  }

  ctx.restore();

  // Construct synthetic 478 MediaPipe landmarks in normalized (0..1) image space
  // Note: because mirrored=true is passed during AR rendering, we generate un-mirrored
  // normalized coordinates (1 - screenX/width) so AR aligns 1:1 with the rendered face!
  const landmarks: NormalizedLandmark[] = new Array(478);
  const toNorm = (localX: number, localY: number): NormalizedLandmark => {
    const cos = Math.cos(headRoll);
    const sin = Math.sin(headRoll);
    const screenX = cx + localX * cos - localY * sin;
    const screenY = cy + localX * sin + localY * cos;
    return {
      x: 1 - screenX / width,
      y: screenY / height,
      z: 0,
      visibility: 1,
    };
  };

  // Default fill
  const centerPt = toNorm(0, 0);
  for (let i = 0; i < 478; i++) {
    landmarks[i] = centerPt;
  }

  // Key anchor landmarks used by arRenderer
  landmarks[10] = toNorm(0, -faceR * 0.88); // forehead
  landmarks[152] = toNorm(0, faceR * 1.0); // chin
  landmarks[1] = toNorm(0, faceR * 0.24); // nose tip
  landmarks[168] = toNorm(0, -faceR * 0.04); // nose bridge
  landmarks[234] = toNorm(-faceR * 0.84, 0); // temple L
  landmarks[454] = toNorm(faceR * 0.84, 0); // temple R
  landmarks[116] = toNorm(-faceR * 0.56, faceR * 0.24); // cheek L
  landmarks[345] = toNorm(faceR * 0.56, faceR * 0.24); // cheek R
  landmarks[123] = toNorm(-faceR * 0.64, faceR * 0.32);
  landmarks[352] = toNorm(faceR * 0.64, faceR * 0.32);

  // Eyes & irises
  landmarks[33] = toNorm(-eyeX - faceR * 0.14, eyeY);
  landmarks[133] = toNorm(-eyeX + faceR * 0.14, eyeY);
  landmarks[362] = toNorm(eyeX - faceR * 0.14, eyeY);
  landmarks[263] = toNorm(eyeX + faceR * 0.14, eyeY);
  landmarks[468] = toNorm(-eyeX, eyeY);
  landmarks[473] = toNorm(eyeX, eyeY);

  // Outer & inner lip rings for Velvet Matte Lipstick
  const outerLipIdx = [
    61, 185, 40, 39, 37, 0, 267, 269, 270, 409, 291, 375, 321, 405, 314, 17, 84,
    181, 91, 146,
  ];
  const innerLipIdx = [
    78, 191, 80, 81, 82, 13, 312, 311, 310, 415, 308, 324, 318, 402, 317, 14, 87,
    178, 88, 95,
  ];

  const lipH = faceR * (0.11 + jawOpen * 0.14);
  outerLipIdx.forEach((idx, i) => {
    const a = (i / outerLipIdx.length) * Math.PI * 2 + Math.PI;
    const lx = Math.cos(a) * mouthW * 0.92;
    const ly = mouthY + Math.sin(a) * lipH + (Math.sin(a) > 0 ? smile * faceR * 0.05 : 0);
    landmarks[idx] = toNorm(lx, ly);
  });

  const innerH = faceR * (0.02 + jawOpen * 0.13);
  innerLipIdx.forEach((idx, i) => {
    const a = (i / innerLipIdx.length) * Math.PI * 2 + Math.PI;
    const lx = Math.cos(a) * mouthW * 0.68;
    const ly = mouthY + Math.sin(a) * innerH;
    landmarks[idx] = toNorm(lx, ly);
  });

  return [
    {
      landmarks,
      blendshapes: {
        mouthSmileLeft: smile,
        mouthSmileRight: smile,
        jawOpen,
        eyeBlinkLeft: blink,
        eyeBlinkRight: blink,
      },
    },
  ];
}
