import type { NormalizedLandmark } from '@mediapipe/tasks-vision';
import type { ArEffectId, HeadPose3D } from '../types';
import { extractPoseFromMatrix, type TrackedFace } from './faceTracker';

interface Pt {
  x: number;
  y: number;
}

interface FaceMetrics {
  pts: (idx: number) => Pt;
  leftEye: Pt;
  rightEye: Pt;
  eyeMid: Pt;
  eyeDist: number;
  forehead: Pt;
  chin: Pt;
  noseTip: Pt;
  noseBridge: Pt;
  leftTemple: Pt;
  rightTemple: Pt;
  leftCheek: Pt;
  rightCheek: Pt;
  faceWidth: number;
  faceHeight: number;
  roll: number;
  /** Approximate normalized horizontal yaw (-1..+1) */
  yaw: number;
  /** Approximate normalized vertical pitch (-1..+1) */
  pitch: number;
  /** 3D yaw in radians */
  yawRad: number;
  /** 3D pitch in radians */
  pitchRad: number;
  poseSource: 'matrix' | 'heuristic';
  smile: number;
  jawOpen: number;
}

// MediaPipe 468-landmark lip contours
const OUTER_LIP_INDICES = [
  61, 185, 40, 39, 37, 0, 267, 269, 270, 409, 291, 375, 321, 405, 314, 17, 84,
  181, 91, 146,
];
const INNER_LIP_INDICES = [
  78, 191, 80, 81, 82, 13, 312, 311, 310, 415, 308, 324, 318, 402, 317, 14, 87,
  178, 88, 95,
];

function computeMetrics(
  face: TrackedFace,
  width: number,
  height: number,
  mirrored: boolean
): FaceMetrics {
  const lm: NormalizedLandmark[] = face.landmarks;
  const pts = (idx: number): Pt => {
    const p = lm[idx] ?? lm[0] ?? { x: 0.5, y: 0.5, z: 0 };
    return {
      x: (mirrored ? 1 - p.x : p.x) * width,
      y: p.y * height,
    };
  };

  // Eye centers (use iris 468/473 if available, else eye corner midpoints)
  const rawLeftEye =
    lm.length > 473
      ? pts(468)
      : {
          x: (pts(33).x + pts(133).x) * 0.5,
          y: (pts(33).y + pts(133).y) * 0.5,
        };
  const rawRightEye =
    lm.length > 473
      ? pts(473)
      : {
          x: (pts(362).x + pts(263).x) * 0.5,
          y: (pts(362).y + pts(263).y) * 0.5,
        };

  // Ensure leftEye is visually on the left side of the canvas so roll stays in (-PI/2, PI/2)
  const leftEye = rawLeftEye.x <= rawRightEye.x ? rawLeftEye : rawRightEye;
  const rightEye = rawLeftEye.x <= rawRightEye.x ? rawRightEye : rawLeftEye;

  const eyeMid = {
    x: (leftEye.x + rightEye.x) * 0.5,
    y: (leftEye.y + rightEye.y) * 0.5,
  };
  const eyeDist = Math.max(
    12,
    Math.hypot(rightEye.x - leftEye.x, rightEye.y - leftEye.y)
  );
  const roll = Math.atan2(rightEye.y - leftEye.y, rightEye.x - leftEye.x);

  const rawLeftTemple = pts(234);
  const rawRightTemple = pts(454);
  const leftTemple =
    rawLeftTemple.x <= rawRightTemple.x ? rawLeftTemple : rawRightTemple;
  const rightTemple =
    rawLeftTemple.x <= rawRightTemple.x ? rawRightTemple : rawLeftTemple;

  const rawLeftCheek = pts(116);
  const rawRightCheek = pts(345);
  const leftCheek =
    rawLeftCheek.x <= rawRightCheek.x ? rawLeftCheek : rawRightCheek;
  const rightCheek =
    rawLeftCheek.x <= rawRightCheek.x ? rawRightCheek : rawLeftCheek;

  const forehead = pts(10);
  const chin = pts(152);
  const noseTip = pts(1);
  const noseBridge = pts(168);

  const faceWidth = Math.max(
    eyeDist * 1.9,
    Math.hypot(rightTemple.x - leftTemple.x, rightTemple.y - leftTemple.y)
  );
  const faceHeight = Math.max(
    eyeDist * 2.3,
    Math.hypot(chin.x - forehead.x, chin.y - forehead.y)
  );

  // 3D Head Pose: prefer MediaPipe facialTransformationMatrixes when available,
  // with clean fallback to 2D landmark/eye-ratio heuristic
  const matrixPose =
    face.pose?.source === 'matrix'
      ? face.pose
      : face.transformationMatrix
      ? extractPoseFromMatrix(face.transformationMatrix)
      : undefined;

  let yawRad: number;
  let pitchRad: number;
  let yaw: number;
  let pitch: number;
  let poseSource: 'matrix' | 'heuristic';

  if (matrixPose) {
    yawRad = mirrored ? -matrixPose.yaw : matrixPose.yaw;
    pitchRad = matrixPose.pitch;
    yaw = Math.max(-1, Math.min(1, yawRad / 0.65));
    pitch = Math.max(-1, Math.min(1, pitchRad / 0.5));
    poseSource = 'matrix';
  } else {
    const templeMidX = (leftTemple.x + rightTemple.x) * 0.5;
    yaw = Math.max(
      -1,
      Math.min(1, ((noseTip.x - templeMidX) / (faceWidth * 0.5)) * 1.6)
    );
    const verticalRatio = (noseTip.y - forehead.y) / Math.max(1, faceHeight);
    pitch = Math.max(-1, Math.min(1, (verticalRatio - 0.56) * 4));
    yawRad = yaw * 0.65;
    pitchRad = pitch * 0.5;
    poseSource = 'heuristic';
  }

  const smile =
    ((face.blendshapes.mouthSmileLeft ?? 0) +
      (face.blendshapes.mouthSmileRight ?? 0)) *
    0.5;
  const jawOpen = face.blendshapes.jawOpen ?? 0;

  return {
    pts,
    leftEye,
    rightEye,
    eyeMid,
    eyeDist,
    forehead,
    chin,
    noseTip,
    noseBridge,
    leftTemple,
    rightTemple,
    leftCheek,
    rightCheek,
    faceWidth,
    faceHeight,
    roll,
    yaw,
    pitch,
    yawRad,
    pitchRad,
    poseSource,
    smile,
    jawOpen,
  };
}

/**
 * Extracts screen-space 3D pose (radians) for telemetry/debugging without requiring an active AR prop.
 */
export function getFacePoseSummary(
  face: TrackedFace,
  width: number,
  height: number,
  mirrored: boolean
): HeadPose3D {
  const m = computeMetrics(face, width, height, mirrored);
  return {
    yaw: m.yawRad,
    pitch: m.pitchRad,
    roll: m.roll,
    source: m.poseSource,
  };
}

function applyHeadPerspective(
  ctx: CanvasRenderingContext2D,
  anchorX: number,
  anchorY: number,
  m: FaceMetrics,
  extraRoll = 0
) {
  ctx.translate(anchorX, anchorY);
  ctx.rotate(m.roll + extraRoll);
  const scaleX = Math.max(0.68, Math.cos(m.yawRad * 0.75));
  const scaleY = Math.max(0.76, Math.cos(m.pitchRad * 0.6));
  ctx.scale(scaleX, scaleY);
}

function applyEyePerspective(ctx: CanvasRenderingContext2D, m: FaceMetrics) {
  const d = m.eyeDist;
  const shiftX = m.yaw * d * 0.08;
  const shiftY = m.pitch * d * 0.09;
  ctx.translate(m.eyeMid.x + shiftX, m.eyeMid.y + shiftY);
  ctx.rotate(m.roll);
  const scaleX = Math.max(0.55, Math.cos(m.yawRad * 0.85));
  const scaleY = Math.max(0.7, Math.cos(m.pitchRad * 0.7));
  ctx.scale(scaleX, scaleY);
}

/**
 * Render an AR effect across all detected faces on the overlay canvas.
 */
export function renderArEffects(
  ctx: CanvasRenderingContext2D,
  faces: TrackedFace[],
  effectId: ArEffectId,
  width: number,
  height: number,
  mirrored: boolean,
  timeMs: number
) {
  if (effectId === 'none' || faces.length === 0) return;

  for (const face of faces) {
    if (!face.landmarks || face.landmarks.length < 400) continue;
    const m = computeMetrics(face, width, height, mirrored);
    ctx.save();
    switch (effectId) {
      case 'party-hat':
        drawPartyHat(ctx, m);
        break;
      case 'vintage-beret':
        drawVintageBeret(ctx, m);
        break;
      case 'cowboy-hat':
        drawCowboyHat(ctx, m);
        break;
      case 'bunny-ears':
        drawBunnyEars(ctx, m, timeMs);
        break;
      case 'halo-horns':
        drawHaloHorns(ctx, m, timeMs);
        break;
      case 'y2k-shades':
        drawY2kShades(ctx, m);
        break;
      case 'pixel-glasses':
        drawPixelGlasses(ctx, m);
        break;
      case 'cat-eye':
        drawCatEyeGlasses(ctx, m);
        break;
      case 'round-wire':
        drawRoundWireGlasses(ctx, m);
        break;
      case 'heart-glasses':
        drawHeartGlasses(ctx, m);
        break;
      case 'matte-lipstick':
        drawMatteLipstick(ctx, m);
        break;
      case 'igari-blush':
        drawIgariBlush(ctx, m);
        break;
      case 'cute-freckles':
        drawCuteFreckles(ctx, m);
        break;
      case 'mini-tattoos':
        drawMiniTattoos(ctx, m);
        break;
      case 'comic-reactive':
        drawComicReactive(ctx, m, timeMs);
        break;
    }
    ctx.restore();
  }
}

/* ==========================================================================
   HEAD EFFECTS (1-5) — Forehead / Temple Anchors with scale, roll, yaw, pitch
   ========================================================================== */

function drawPartyHat(ctx: CanvasRenderingContext2D, m: FaceMetrics) {
  const w = m.faceWidth * 0.72;
  const h = w * 1.18;
  const anchorX = m.forehead.x + m.yaw * m.faceWidth * 0.08;
  const anchorY = m.forehead.y - m.faceHeight * (0.04 - m.pitch * 0.05);

  applyHeadPerspective(ctx, anchorX, anchorY, m);

  // Soft shadow on forehead
  ctx.fillStyle = 'rgba(24, 24, 22, 0.22)';
  ctx.beginPath();
  ctx.ellipse(0, 6, w * 0.48, w * 0.1, 0, 0, Math.PI * 2);
  ctx.fill();

  // Cone silhouette
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(0, -h);
  ctx.lineTo(-w * 0.5, 0);
  ctx.quadraticCurveTo(0, w * 0.16, w * 0.5, 0);
  ctx.closePath();
  ctx.clip();

  // Archival paper cream base
  const grad = ctx.createLinearGradient(-w * 0.5, -h * 0.5, w * 0.5, 0);
  grad.addColorStop(0, '#F5EFE2');
  grad.addColorStop(0.55, '#EFE6D5');
  grad.addColorStop(1, '#D5C9B4');
  ctx.fillStyle = grad;
  ctx.fillRect(-w * 0.6, -h - 10, w * 1.2, h + w * 0.3);

  // Diagonal vintage stripes (crimson & ochre)
  ctx.strokeStyle = '#D9381E';
  ctx.lineWidth = w * 0.085;
  for (let i = -3; i <= 4; i++) {
    ctx.beginPath();
    ctx.moveTo(-w * 0.7 + i * w * 0.28, -h);
    ctx.lineTo(-w * 0.2 + i * w * 0.28, w * 0.2);
    ctx.stroke();
  }
  ctx.strokeStyle = '#D49A3A';
  ctx.lineWidth = w * 0.035;
  for (let i = -3; i <= 4; i++) {
    ctx.beginPath();
    ctx.moveTo(-w * 0.56 + i * w * 0.28, -h);
    ctx.lineTo(-w * 0.06 + i * w * 0.28, w * 0.2);
    ctx.stroke();
  }
  ctx.restore();

  // Crisp outline
  ctx.strokeStyle = '#181816';
  ctx.lineWidth = Math.max(1.5, w * 0.018);
  ctx.beginPath();
  ctx.moveTo(0, -h);
  ctx.lineTo(-w * 0.5, 0);
  ctx.quadraticCurveTo(0, w * 0.16, w * 0.5, 0);
  ctx.closePath();
  ctx.stroke();

  // Scalloped paper trim along base
  const dots = 7;
  for (let i = 0; i < dots; i++) {
    const t = i / (dots - 1);
    const x = -w * 0.44 + t * w * 0.88;
    const y = Math.sin(t * Math.PI) * w * 0.08 + 2;
    ctx.fillStyle = i % 2 === 0 ? '#D9381E' : '#F5F2EB';
    ctx.beginPath();
    ctx.arc(x, y, w * 0.055, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#181816';
    ctx.lineWidth = Math.max(1, w * 0.012);
    ctx.stroke();
  }

  // Top pom-pom
  const pomR = w * 0.12;
  ctx.fillStyle = '#D9381E';
  ctx.beginPath();
  ctx.arc(0, -h, pomR, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#181816';
  ctx.lineWidth = Math.max(1.4, w * 0.016);
  ctx.stroke();
  ctx.fillStyle = 'rgba(255,255,255,0.35)';
  ctx.beginPath();
  ctx.arc(-pomR * 0.3, -h - pomR * 0.3, pomR * 0.28, 0, Math.PI * 2);
  ctx.fill();
}

function drawVintageBeret(ctx: CanvasRenderingContext2D, m: FaceMetrics) {
  const w = m.faceWidth * 1.24;
  const h = w * 0.46;
  const anchorX = m.forehead.x + m.faceWidth * 0.07 + m.yaw * m.faceWidth * 0.09;
  const anchorY = m.forehead.y - m.faceHeight * (0.05 - m.pitch * 0.05);

  applyHeadPerspective(ctx, anchorX, anchorY, m, -0.14);

  // Subtle shadow under band
  ctx.fillStyle = 'rgba(18, 16, 15, 0.28)';
  ctx.beginPath();
  ctx.ellipse(-w * 0.04, h * 0.16, w * 0.44, h * 0.16, 0, 0, Math.PI * 2);
  ctx.fill();

  // Main wool body
  const grad = ctx.createRadialGradient(-w * 0.15, -h * 0.55, w * 0.05, 0, -h * 0.1, w * 0.65);
  grad.addColorStop(0, '#A63429');
  grad.addColorStop(0.65, '#7A211B');
  grad.addColorStop(1, '#4C1310');

  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.moveTo(-w * 0.46, h * 0.12);
  ctx.bezierCurveTo(-w * 0.58, -h * 0.62, -w * 0.18, -h * 1.05, w * 0.22, -h * 0.9);
  ctx.bezierCurveTo(w * 0.56, -h * 0.78, w * 0.58, -h * 0.1, w * 0.38, h * 0.14);
  ctx.quadraticCurveTo(-w * 0.02, h * 0.25, -w * 0.46, h * 0.12);
  ctx.closePath();
  ctx.fill();

  ctx.strokeStyle = '#2B0D0B';
  ctx.lineWidth = Math.max(1.8, w * 0.012);
  ctx.stroke();

  // Soft fold crease
  ctx.strokeStyle = 'rgba(40, 10, 8, 0.42)';
  ctx.lineWidth = Math.max(2, w * 0.018);
  ctx.beginPath();
  ctx.moveTo(-w * 0.28, -h * 0.12);
  ctx.quadraticCurveTo(w * 0.05, -h * 0.28, w * 0.34, -h * 0.02);
  ctx.stroke();

  // Dark leather headband rim
  ctx.fillStyle = '#241E1C';
  ctx.beginPath();
  ctx.moveTo(-w * 0.43, h * 0.08);
  ctx.quadraticCurveTo(-w * 0.04, h * 0.22, w * 0.36, h * 0.09);
  ctx.lineTo(w * 0.34, h * 0.19);
  ctx.quadraticCurveTo(-w * 0.04, h * 0.31, -w * 0.41, h * 0.18);
  ctx.closePath();
  ctx.fill();

  // Little beret stem (cabillou)
  ctx.strokeStyle = '#521512';
  ctx.lineWidth = Math.max(3, w * 0.032);
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(w * 0.06, -h * 0.9);
  ctx.quadraticCurveTo(w * 0.12, -h * 1.12, w * 0.17, -h * 1.07);
  ctx.stroke();
}

function drawCowboyHat(ctx: CanvasRenderingContext2D, m: FaceMetrics) {
  const w = m.faceWidth * 1.65;
  const h = w * 0.48;
  const anchorX = m.forehead.x + m.yaw * m.faceWidth * 0.1;
  const anchorY = m.forehead.y - m.faceHeight * (0.06 - m.pitch * 0.05);

  applyHeadPerspective(ctx, anchorX, anchorY, m);

  // Back brim
  ctx.fillStyle = '#6E4121';
  ctx.beginPath();
  ctx.ellipse(0, 0, w * 0.5, h * 0.22, 0, Math.PI, Math.PI * 2);
  ctx.fill();

  // Crown (pinched cattleman silhouette)
  const crownGrad = ctx.createLinearGradient(-w * 0.25, -h, w * 0.25, 0);
  crownGrad.addColorStop(0, '#B87A48');
  crownGrad.addColorStop(0.5, '#9A5E31');
  crownGrad.addColorStop(1, '#6D3E1E');

  ctx.fillStyle = crownGrad;
  ctx.beginPath();
  ctx.moveTo(-w * 0.26, 0);
  ctx.bezierCurveTo(-w * 0.27, -h * 0.88, -w * 0.11, -h * 0.96, -w * 0.06, -h * 0.72);
  ctx.quadraticCurveTo(0, -h * 0.62, w * 0.06, -h * 0.72);
  ctx.bezierCurveTo(w * 0.11, -h * 0.96, w * 0.27, -h * 0.88, w * 0.26, 0);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = '#381E0E';
  ctx.lineWidth = Math.max(1.6, w * 0.008);
  ctx.stroke();

  // Dark leather band + brass buckle
  ctx.fillStyle = '#2B1B12';
  ctx.beginPath();
  ctx.moveTo(-w * 0.255, -h * 0.14);
  ctx.quadraticCurveTo(0, -h * 0.02, w * 0.255, -h * 0.14);
  ctx.lineTo(w * 0.26, 0);
  ctx.quadraticCurveTo(0, h * 0.1, -w * 0.26, 0);
  ctx.closePath();
  ctx.fill();

  // Brass buckle
  ctx.strokeStyle = '#E0B24C';
  ctx.lineWidth = Math.max(2, w * 0.012);
  ctx.strokeRect(-w * 0.045, -h * 0.1, w * 0.09, h * 0.12);

  // Curved front brim
  const brimGrad = ctx.createLinearGradient(-w * 0.52, 0, w * 0.52, 0);
  brimGrad.addColorStop(0, '#854E27');
  brimGrad.addColorStop(0.5, '#B87846');
  brimGrad.addColorStop(1, '#784420');

  ctx.fillStyle = brimGrad;
  ctx.beginPath();
  ctx.moveTo(-w * 0.52, -h * 0.22);
  ctx.quadraticCurveTo(-w * 0.34, h * 0.24, 0, h * 0.14);
  ctx.quadraticCurveTo(w * 0.34, h * 0.24, w * 0.52, -h * 0.22);
  ctx.quadraticCurveTo(w * 0.32, h * 0.08, 0, 0);
  ctx.quadraticCurveTo(-w * 0.32, h * 0.08, -w * 0.52, -h * 0.22);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = '#381E0E';
  ctx.lineWidth = Math.max(1.6, w * 0.008);
  ctx.stroke();
}

function drawBunnyEars(ctx: CanvasRenderingContext2D, m: FaceMetrics, timeMs: number) {
  const s = m.faceWidth;
  const anchorX = m.forehead.x + m.yaw * s * 0.06;
  const anchorY = m.forehead.y - m.faceHeight * (0.07 - m.pitch * 0.04);

  applyHeadPerspective(ctx, anchorX, anchorY, m);

  // Subtle lively ear sway
  const sway = Math.sin(timeMs * 0.0035) * 0.05;

  const drawSingleEar = (side: -1 | 1, droop: boolean) => {
    ctx.save();
    ctx.translate(side * s * 0.24, 0);
    ctx.rotate(side * (0.16 + sway));

    const earW = s * 0.21;
    const earH = s * 0.72;

    // Outer white plush ear
    ctx.fillStyle = '#F7F3EB';
    ctx.strokeStyle = '#2B2825';
    ctx.lineWidth = Math.max(1.6, s * 0.012);

    ctx.beginPath();
    if (!droop) {
      ctx.moveTo(-earW * 0.45, 0);
      ctx.bezierCurveTo(-earW * 0.9, -earH * 0.45, -earW * 0.65, -earH, 0, -earH);
      ctx.bezierCurveTo(earW * 0.65, -earH, earW * 0.9, -earH * 0.45, earW * 0.45, 0);
    } else {
      // Slightly folded playful ear tip
      ctx.moveTo(-earW * 0.45, 0);
      ctx.bezierCurveTo(-earW * 0.85, -earH * 0.45, -earW * 0.35, -earH * 0.92, earW * 0.1, -earH * 0.82);
      ctx.bezierCurveTo(earW * 0.95, -earH * 0.65, earW * 1.1, -earH * 0.28, earW * 0.45, 0);
    }
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Inner blush pink ear
    ctx.fillStyle = '#F0B6BE';
    ctx.beginPath();
    if (!droop) {
      ctx.moveTo(-earW * 0.24, -earH * 0.08);
      ctx.bezierCurveTo(-earW * 0.5, -earH * 0.45, -earW * 0.35, -earH * 0.85, 0, -earH * 0.85);
      ctx.bezierCurveTo(earW * 0.35, -earH * 0.85, earW * 0.5, -earH * 0.45, earW * 0.24, -earH * 0.08);
    } else {
      ctx.moveTo(-earW * 0.22, -earH * 0.08);
      ctx.bezierCurveTo(-earW * 0.46, -earH * 0.4, -earW * 0.15, -earH * 0.74, earW * 0.12, -earH * 0.66);
      ctx.bezierCurveTo(earW * 0.56, -earH * 0.52, earW * 0.58, -earH * 0.25, earW * 0.24, -earH * 0.08);
    }
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  };

  drawSingleEar(-1, false);
  drawSingleEar(1, true);

  // Subtle fabric headband
  ctx.strokeStyle = '#2B2825';
  ctx.lineWidth = Math.max(3, s * 0.032);
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(-s * 0.45, s * 0.07);
  ctx.quadraticCurveTo(0, -s * 0.05, s * 0.45, s * 0.07);
  ctx.stroke();
}

function drawHaloHorns(ctx: CanvasRenderingContext2D, m: FaceMetrics, timeMs: number) {
  const s = m.faceWidth;
  const anchorX = m.forehead.x + m.yaw * s * 0.07;
  const anchorY = m.forehead.y - m.faceHeight * (0.1 - m.pitch * 0.04);

  applyHeadPerspective(ctx, anchorX, anchorY, m);

  // Reactive blend: big smile transitions smoothly from Angel Halo to Crimson Devil Horns!
  const devilFactor = Math.max(0, Math.min(1, (m.smile - 0.32) * 3.0));
  const angelFactor = 1 - devilFactor * 0.85;

  // Angel Halo
  if (angelFactor > 0.05) {
    const floatY = -s * 0.36 + Math.sin(timeMs * 0.004) * s * 0.025;
    ctx.save();
    ctx.globalAlpha = angelFactor;
    ctx.shadowColor = 'rgba(245, 200, 75, 0.75)';
    ctx.shadowBlur = s * 0.12;
    ctx.strokeStyle = '#F7C948';
    ctx.lineWidth = Math.max(4, s * 0.048);
    ctx.beginPath();
    ctx.ellipse(0, floatY, s * 0.38, s * 0.11, 0, 0, Math.PI * 2);
    ctx.stroke();

    ctx.strokeStyle = '#FFF5CC';
    ctx.lineWidth = Math.max(1.5, s * 0.018);
    ctx.beginPath();
    ctx.ellipse(0, floatY - 1, s * 0.38, s * 0.11, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  // Devil Horns (subtle at rest, full crimson when smiling)
  const hornAlpha = Math.max(0.18, devilFactor);
  ctx.save();
  ctx.globalAlpha = hornAlpha;
  for (const side of [-1, 1] as const) {
    ctx.save();
    ctx.translate(side * s * 0.28, s * 0.02);
    ctx.scale(side, 1);

    const hornGrad = ctx.createLinearGradient(0, 0, s * 0.15, -s * 0.36);
    hornGrad.addColorStop(0, '#6E1212');
    hornGrad.addColorStop(0.55, '#D9381E');
    hornGrad.addColorStop(1, '#FF6A4D');

    ctx.fillStyle = hornGrad;
    ctx.strokeStyle = '#2B0906';
    ctx.lineWidth = Math.max(1.5, s * 0.012);
    ctx.beginPath();
    ctx.moveTo(-s * 0.08, 0);
    ctx.quadraticCurveTo(-s * 0.02, -s * 0.22, s * 0.15, -s * 0.36);
    ctx.quadraticCurveTo(s * 0.13, -s * 0.12, s * 0.09, 0);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }
  ctx.restore();
}

/* ==========================================================================
   EYE EFFECTS (6-10) — Anchored to Pupil Distance & Inter-Ocular Roll Angle
   ========================================================================== */

function drawY2kShades(ctx: CanvasRenderingContext2D, m: FaceMetrics) {
  const d = m.eyeDist;
  applyEyePerspective(ctx, m);

  const lensW = d * 0.92;
  const lensH = d * 0.44;
  const bridge = d * 0.12;

  // Rimless tinted wraparound lenses (rose-to-amber gradient)
  const drawLens = (side: -1 | 1) => {
    ctx.save();
    const x0 = side * bridge;
    const x1 = side * (bridge + lensW);

    const grad = ctx.createLinearGradient(0, -lensH * 0.5, 0, lensH * 0.5);
    grad.addColorStop(0, 'rgba(217, 66, 134, 0.78)');
    grad.addColorStop(0.55, 'rgba(237, 132, 102, 0.68)');
    grad.addColorStop(1, 'rgba(255, 208, 128, 0.56)');

    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.moveTo(x0, -lensH * 0.35);
    ctx.lineTo(x1, -lensH * 0.46);
    ctx.quadraticCurveTo(x1 + side * lensW * 0.08, 0, x1 - side * lensW * 0.12, lensH * 0.48);
    ctx.lineTo(x0 + side * lensW * 0.06, lensH * 0.42);
    ctx.quadraticCurveTo(x0, 0, x0, -lensH * 0.35);
    ctx.closePath();
    ctx.fill();

    // Subtle specular reflection stripe
    ctx.fillStyle = 'rgba(255, 255, 255, 0.28)';
    ctx.beginPath();
    ctx.moveTo(x0 + side * lensW * 0.18, -lensH * 0.36);
    ctx.lineTo(x0 + side * lensW * 0.36, -lensH * 0.38);
    ctx.lineTo(x0 + side * lensW * 0.18, lensH * 0.4);
    ctx.lineTo(x0 + side * lensW * 0.06, lensH * 0.38);
    ctx.closePath();
    ctx.fill();

    // Tiny chrome rimless bolt studs
    ctx.fillStyle = '#E8E6E1';
    ctx.beginPath();
    ctx.arc(x0 + side * lensW * 0.08, -lensH * 0.08, d * 0.032, 0, Math.PI * 2);
    ctx.arc(x1 - side * lensW * 0.08, -lensH * 0.12, d * 0.032, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  };

  drawLens(-1);
  drawLens(1);

  // Thin brushed silver nose bridge
  ctx.strokeStyle = '#DCD9D2';
  ctx.lineWidth = Math.max(2, d * 0.045);
  ctx.beginPath();
  ctx.moveTo(-bridge - lensW * 0.06, -lensH * 0.08);
  ctx.quadraticCurveTo(0, -lensH * 0.22, bridge + lensW * 0.06, -lensH * 0.08);
  ctx.stroke();
}

function drawPixelGlasses(ctx: CanvasRenderingContext2D, m: FaceMetrics) {
  const d = m.eyeDist;
  applyEyePerspective(ctx, m);

  // 22x5 classic 8-bit pixel shades grid
  const px = d * 0.105;
  const cols = 22;
  const rows = 5;
  const startX = -(cols * px) / 2;
  const startY = -(rows * px) / 2;

  const grid = [
    '1111111111111111111111',
    '1101122111111011221111',
    '0011221110011122111100',
    '0001111100001111110000',
    '0000111000000111000000',
  ];

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const ch = grid[r][c];
      if (ch === '0') continue;
      ctx.fillStyle = ch === '1' ? '#141412' : '#F5F2EB';
      ctx.fillRect(
        Math.round(startX + c * px),
        Math.round(startY + r * px),
        Math.ceil(px),
        Math.ceil(px)
      );
    }
  }
}

function drawCatEyeGlasses(ctx: CanvasRenderingContext2D, m: FaceMetrics) {
  const d = m.eyeDist;
  applyEyePerspective(ctx, m);

  const drawWing = (side: -1 | 1) => {
    ctx.save();
    ctx.scale(side, 1);

    // Outer tortoiseshell acetate frame
    ctx.fillStyle = '#3B1E10';
    ctx.strokeStyle = '#1A0D07';
    ctx.lineWidth = Math.max(1.5, d * 0.025);

    ctx.beginPath();
    ctx.moveTo(d * 0.08, -d * 0.14);
    ctx.bezierCurveTo(d * 0.42, -d * 0.34, d * 0.95, -d * 0.44, d * 1.18, -d * 0.42);
    ctx.bezierCurveTo(d * 1.12, -d * 0.05, d * 0.98, d * 0.38, d * 0.56, d * 0.38);
    ctx.bezierCurveTo(d * 0.24, d * 0.38, d * 0.1, d * 0.16, d * 0.08, -d * 0.14);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Warm tortoiseshell amber highlights on rim
    ctx.strokeStyle = '#A85E2B';
    ctx.lineWidth = Math.max(2, d * 0.045);
    ctx.beginPath();
    ctx.moveTo(d * 0.25, -d * 0.2);
    ctx.quadraticCurveTo(d * 0.72, -d * 0.34, d * 1.06, -d * 0.35);
    ctx.stroke();

    // Dark smoke lens
    const lensGrad = ctx.createLinearGradient(0, -d * 0.3, 0, d * 0.3);
    lensGrad.addColorStop(0, 'rgba(24, 22, 20, 0.9)');
    lensGrad.addColorStop(1, 'rgba(54, 42, 34, 0.75)');
    ctx.fillStyle = lensGrad;
    ctx.beginPath();
    ctx.moveTo(d * 0.17, -d * 0.08);
    ctx.bezierCurveTo(d * 0.44, -d * 0.24, d * 0.86, -d * 0.3, d * 1.0, -d * 0.28);
    ctx.bezierCurveTo(d * 0.96, 0, d * 0.86, d * 0.28, d * 0.55, d * 0.28);
    ctx.bezierCurveTo(d * 0.3, d * 0.28, d * 0.18, d * 0.1, d * 0.17, -d * 0.08);
    ctx.closePath();
    ctx.fill();

    // Corner gold pin stud
    ctx.fillStyle = '#E0B963';
    ctx.beginPath();
    ctx.arc(d * 1.03, -d * 0.33, d * 0.032, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();
  };

  drawWing(-1);
  drawWing(1);

  // Nose bridge
  ctx.fillStyle = '#3B1E10';
  ctx.fillRect(-d * 0.12, -d * 0.16, d * 0.24, d * 0.11);
}

function drawRoundWireGlasses(ctx: CanvasRenderingContext2D, m: FaceMetrics) {
  const d = m.eyeDist;
  applyEyePerspective(ctx, m);

  const r = d * 0.42;
  const cx = d * 0.52;

  for (const side of [-1, 1] as const) {
    // Subtle anti-reflective glass sheen
    ctx.fillStyle = 'rgba(235, 244, 240, 0.16)';
    ctx.beginPath();
    ctx.arc(side * cx, 0, r, 0, Math.PI * 2);
    ctx.fill();

    // Thin diagonal glint
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.42)';
    ctx.lineWidth = Math.max(1.5, d * 0.03);
    ctx.beginPath();
    ctx.moveTo(side * cx - r * 0.45, -r * 0.35);
    ctx.lineTo(side * cx - r * 0.1, -r * 0.62);
    ctx.stroke();

    // Brushed brass wire rim
    ctx.strokeStyle = '#B8944C';
    ctx.lineWidth = Math.max(2.2, d * 0.045);
    ctx.beginPath();
    ctx.arc(side * cx, 0, r, 0, Math.PI * 2);
    ctx.stroke();

    // Temple arms hint
    ctx.beginPath();
    ctx.moveTo(side * (cx + r), 0);
    ctx.lineTo(side * (cx + r + d * 0.16), -d * 0.04);
    ctx.stroke();
  }

  // Arched wire nose bridge
  ctx.strokeStyle = '#B8944C';
  ctx.lineWidth = Math.max(2, d * 0.042);
  ctx.beginPath();
  ctx.moveTo(-(cx - r), -d * 0.04);
  ctx.quadraticCurveTo(0, -d * 0.2, cx - r, -d * 0.04);
  ctx.stroke();
}

function drawHeartGlasses(ctx: CanvasRenderingContext2D, m: FaceMetrics) {
  const d = m.eyeDist;
  applyEyePerspective(ctx, m);

  const drawHeartPath = (cx: number, cy: number, size: number) => {
    ctx.beginPath();
    ctx.moveTo(cx, cy + size * 0.52);
    ctx.bezierCurveTo(
      cx - size * 0.8,
      cy + size * 0.04,
      cx - size * 0.78,
      cy - size * 0.62,
      cx,
      cy - size * 0.24
    );
    ctx.bezierCurveTo(
      cx + size * 0.78,
      cy - size * 0.62,
      cx + size * 0.8,
      cy + size * 0.04,
      cx,
      cy + size * 0.52
    );
    ctx.closePath();
  };

  const cx = d * 0.53;
  const size = d * 0.78;

  for (const side of [-1, 1] as const) {
    // Rose-tinted glass lens
    drawHeartPath(side * cx, 0, size);
    ctx.fillStyle = 'rgba(217, 56, 30, 0.34)';
    ctx.fill();

    // Specular highlight
    ctx.fillStyle = 'rgba(255, 255, 255, 0.36)';
    ctx.beginPath();
    ctx.ellipse(side * cx - size * 0.24, -size * 0.2, size * 0.12, size * 0.06, -0.5, 0, Math.PI * 2);
    ctx.fill();

    // Thick crimson acetate rim
    drawHeartPath(side * cx, 0, size);
    ctx.strokeStyle = '#D9381E';
    ctx.lineWidth = Math.max(3, d * 0.085);
    ctx.stroke();
    ctx.strokeStyle = '#7A190B';
    ctx.lineWidth = Math.max(1, d * 0.018);
    ctx.stroke();
  }

  // Bridge
  ctx.strokeStyle = '#D9381E';
  ctx.lineWidth = Math.max(2.5, d * 0.065);
  ctx.beginPath();
  ctx.moveTo(-d * 0.14, -d * 0.12);
  ctx.quadraticCurveTo(0, -d * 0.22, d * 0.14, -d * 0.12);
  ctx.stroke();
}

/* ==========================================================================
   FACE MESH & BLENDSHAPE EFFECTS (11-15)
   ========================================================================== */

function drawMatteLipstick(ctx: CanvasRenderingContext2D, m: FaceMetrics) {
  ctx.save();
  ctx.globalCompositeOperation = 'multiply';
  ctx.fillStyle = 'rgba(176, 36, 48, 0.72)';

  ctx.beginPath();
  OUTER_LIP_INDICES.forEach((idx, i) => {
    const p = m.pts(idx);
    if (i === 0) ctx.moveTo(p.x, p.y);
    else ctx.lineTo(p.x, p.y);
  });
  ctx.closePath();

  // Subtract open mouth cavity using evenodd fill rule
  INNER_LIP_INDICES.forEach((idx, i) => {
    const p = m.pts(idx);
    if (i === 0) ctx.moveTo(p.x, p.y);
    else ctx.lineTo(p.x, p.y);
  });
  ctx.closePath();

  ctx.fill('evenodd');

  // Subtle velvet satin sheen on bottom lip center
  ctx.globalCompositeOperation = 'soft-light';
  const lowerLip = m.pts(17);
  const sheenR = m.eyeDist * 0.18;
  const grad = ctx.createRadialGradient(
    lowerLip.x,
    lowerLip.y - sheenR * 0.25,
    1,
    lowerLip.x,
    lowerLip.y - sheenR * 0.25,
    sheenR
  );
  grad.addColorStop(0, 'rgba(255, 220, 220, 0.45)');
  grad.addColorStop(1, 'rgba(255, 220, 220, 0)');
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.arc(lowerLip.x, lowerLip.y - sheenR * 0.25, sheenR, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawIgariBlush(ctx: CanvasRenderingContext2D, m: FaceMetrics) {
  const r = m.eyeDist * 0.48;

  const paintGlow = (x: number, y: number, rx: number, ry: number, alpha: number) => {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(m.roll);
    ctx.scale(1, ry / rx);
    const grad = ctx.createRadialGradient(0, 0, rx * 0.05, 0, 0, rx);
    grad.addColorStop(0, `rgba(232, 92, 82, ${alpha})`);
    grad.addColorStop(0.55, `rgba(242, 126, 108, ${alpha * 0.55})`);
    grad.addColorStop(1, 'rgba(242, 126, 108, 0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(0, 0, rx, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  };

  // High under-eye cheeks + bridge of nose (classic Igari sunburn placement)
  const leftSpot = {
    x: m.leftEye.x * 0.72 + m.leftCheek.x * 0.28,
    y: m.leftEye.y + m.eyeDist * 0.34,
  };
  const rightSpot = {
    x: m.rightEye.x * 0.72 + m.rightCheek.x * 0.28,
    y: m.rightEye.y + m.eyeDist * 0.34,
  };
  const bridgeSpot = {
    x: (m.noseBridge.x + m.noseTip.x) * 0.5,
    y: m.eyeMid.y + m.eyeDist * 0.3,
  };

  paintGlow(leftSpot.x, leftSpot.y, r, r * 0.62, 0.44);
  paintGlow(rightSpot.x, rightSpot.y, r, r * 0.62, 0.44);
  paintGlow(bridgeSpot.x, bridgeSpot.y, r * 0.85, r * 0.42, 0.36);
}

function drawCuteFreckles(ctx: CanvasRenderingContext2D, m: FaceMetrics) {
  // Deterministic sun-kissed freckle offsets around nose bridge & cheeks
  const offsets: Array<[number, number, number, number]> = [
    [-0.78, 0.31, 0.024, 0.55],
    [-0.66, 0.25, 0.018, 0.45],
    [-0.58, 0.37, 0.026, 0.6],
    [-0.48, 0.29, 0.02, 0.5],
    [-0.36, 0.34, 0.022, 0.55],
    [-0.22, 0.28, 0.018, 0.45],
    [-0.1, 0.32, 0.02, 0.52],
    [0.02, 0.27, 0.023, 0.55],
    [0.14, 0.33, 0.019, 0.48],
    [0.28, 0.29, 0.022, 0.54],
    [0.42, 0.36, 0.025, 0.58],
    [0.54, 0.27, 0.02, 0.5],
    [0.64, 0.35, 0.024, 0.55],
    [0.75, 0.3, 0.019, 0.46],
    [-0.7, 0.43, 0.017, 0.4],
    [0.68, 0.42, 0.018, 0.42],
    [-0.42, 0.42, 0.016, 0.38],
    [0.35, 0.41, 0.016, 0.38],
  ];

  ctx.translate(m.eyeMid.x, m.eyeMid.y);
  ctx.rotate(m.roll);

  for (const [ox, oy, radiusScale, alpha] of offsets) {
    ctx.fillStyle = `rgba(116, 66, 36, ${alpha})`;
    ctx.beginPath();
    ctx.arc(
      ox * m.eyeDist,
      oy * m.eyeDist,
      Math.max(1.2, radiusScale * m.eyeDist),
      0,
      Math.PI * 2
    );
    ctx.fill();
  }
}

function drawMiniTattoos(ctx: CanvasRenderingContext2D, m: FaceMetrics) {
  const s = m.eyeDist;

  // 1. Fine-line 4-point sparkle stars near left temple
  const drawStar = (x: number, y: number, r: number, color: string) => {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(m.roll);
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(0, -r);
    ctx.quadraticCurveTo(r * 0.16, -r * 0.16, r, 0);
    ctx.quadraticCurveTo(r * 0.16, r * 0.16, 0, r);
    ctx.quadraticCurveTo(-r * 0.16, r * 0.16, -r, 0);
    ctx.quadraticCurveTo(-r * 0.16, -r * 0.16, 0, -r);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  };

  drawStar(m.leftEye.x - s * 0.34, m.leftEye.y + s * 0.12, s * 0.11, 'rgba(32, 42, 58, 0.82)');
  drawStar(m.leftEye.x - s * 0.48, m.leftEye.y + s * 0.24, s * 0.065, 'rgba(32, 42, 58, 0.72)');

  // 2. Tiny crimson ink heart under left cheek
  ctx.save();
  ctx.translate(m.leftEye.x - s * 0.12, m.leftEye.y + s * 0.36);
  ctx.rotate(m.roll - 0.18);
  const hs = s * 0.085;
  ctx.fillStyle = 'rgba(204, 48, 38, 0.82)';
  ctx.beginPath();
  ctx.moveTo(0, hs * 0.6);
  ctx.bezierCurveTo(-hs, 0, -hs, -hs * 0.85, 0, -hs * 0.3);
  ctx.bezierCurveTo(hs, -hs * 0.85, hs, 0, 0, hs * 0.6);
  ctx.closePath();
  ctx.fill();
  ctx.restore();

  // 3. Delicate fine-line butterfly on right upper cheek
  ctx.save();
  ctx.translate(m.rightEye.x + s * 0.26, m.rightEye.y + s * 0.3);
  ctx.rotate(m.roll + 0.22);
  const bw = s * 0.15;
  ctx.strokeStyle = 'rgba(28, 34, 46, 0.85)';
  ctx.fillStyle = 'rgba(42, 56, 78, 0.25)';
  ctx.lineWidth = Math.max(1.2, s * 0.018);

  for (const side of [-1, 1] as const) {
    // Upper wing
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.bezierCurveTo(side * bw * 0.6, -bw * 0.9, side * bw * 1.2, -bw * 0.25, side * bw * 0.5, bw * 0.1);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Lower wing
    ctx.beginPath();
    ctx.moveTo(0, bw * 0.08);
    ctx.bezierCurveTo(side * bw * 0.8, bw * 0.15, side * bw * 0.7, bw * 0.8, side * bw * 0.1, bw * 0.45);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }
  // Body
  ctx.beginPath();
  ctx.moveTo(0, -bw * 0.35);
  ctx.lineTo(0, bw * 0.45);
  ctx.stroke();
  ctx.restore();
}

function drawComicReactive(ctx: CanvasRenderingContext2D, m: FaceMetrics, timeMs: number) {
  const s = m.eyeDist;
  const smileIntensity = Math.max(0.32, Math.min(1, m.smile * 1.65));
  const jawIntensity = Math.max(0, Math.min(1, (m.jawOpen - 0.18) * 2.4));

  // 1. Anime oval cheek blush + crisp diagonal hatch strokes (intensifies with mouthSmile)
  for (const spot of [
    { x: m.leftEye.x - s * 0.08, y: m.leftEye.y + s * 0.38 },
    { x: m.rightEye.x + s * 0.08, y: m.rightEye.y + s * 0.38 },
  ]) {
    ctx.save();
    ctx.translate(spot.x, spot.y);
    ctx.rotate(m.roll);
    ctx.globalAlpha = smileIntensity;

    const grad = ctx.createRadialGradient(0, 0, s * 0.02, 0, 0, s * 0.32);
    grad.addColorStop(0, 'rgba(245, 102, 102, 0.58)');
    grad.addColorStop(1, 'rgba(245, 102, 102, 0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.ellipse(0, 0, s * 0.32, s * 0.18, 0, 0, Math.PI * 2);
    ctx.fill();

    // 4 crisp manga blush slashes
    ctx.strokeStyle = '#D9381E';
    ctx.lineWidth = Math.max(1.6, s * 0.028);
    ctx.lineCap = 'round';
    for (let i = -1.5; i <= 1.5; i += 1) {
      ctx.beginPath();
      ctx.moveTo(i * s * 0.095 - s * 0.03, s * 0.075);
      ctx.lineTo(i * s * 0.095 + s * 0.04, -s * 0.075);
      ctx.stroke();
    }
    ctx.restore();
  }

  // 2. Reactive comic tears & shock sparkles when jawOpen is triggered!
  if (jawIntensity > 0.08) {
    const wave = (timeMs * 0.006) % 1;
    for (const eye of [m.leftEye, m.rightEye]) {
      ctx.save();
      ctx.translate(eye.x, eye.y + s * 0.16);
      ctx.rotate(m.roll);
      ctx.globalAlpha = jawIntensity * 0.92;

      const streamH = s * (0.55 + jawIntensity * 0.5);
      const tearGrad = ctx.createLinearGradient(0, 0, 0, streamH);
      tearGrad.addColorStop(0, 'rgba(120, 206, 255, 0.88)');
      tearGrad.addColorStop(1, 'rgba(72, 162, 238, 0.32)');

      ctx.fillStyle = tearGrad;
      ctx.beginPath();
      ctx.moveTo(-s * 0.11, 0);
      ctx.quadraticCurveTo(-s * 0.15, streamH * 0.5, -s * 0.07, streamH);
      ctx.lineTo(s * 0.07, streamH);
      ctx.quadraticCurveTo(s * 0.15, streamH * 0.5, s * 0.11, 0);
      ctx.closePath();
      ctx.fill();

      // Animated falling glossy teardrops
      const dropY = wave * streamH;
      ctx.fillStyle = '#E8F7FF';
      ctx.beginPath();
      ctx.arc(-s * 0.03, dropY, s * 0.045, 0, Math.PI * 2);
      ctx.arc(s * 0.04, ((wave + 0.5) % 1) * streamH, s * 0.035, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  } else if (m.smile > 0.45) {
    // Happy manga sparkles around temples when smiling brightly
    const pulse = 0.8 + 0.2 * Math.sin(timeMs * 0.01);
    const drawSparkle = (x: number, y: number, r: number) => {
      ctx.save();
      ctx.translate(x, y);
      ctx.scale(pulse, pulse);
      ctx.fillStyle = '#F5C443';
      ctx.strokeStyle = '#181816';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(0, -r);
      ctx.lineTo(r * 0.25, -r * 0.25);
      ctx.lineTo(r, 0);
      ctx.lineTo(r * 0.25, r * 0.25);
      ctx.lineTo(0, r);
      ctx.lineTo(-r * 0.25, r * 0.25);
      ctx.lineTo(-r, 0);
      ctx.lineTo(-r * 0.25, -r * 0.25);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    };
    drawSparkle(m.leftTemple.x - s * 0.18, m.leftEye.y - s * 0.28, s * 0.15);
    drawSparkle(m.rightTemple.x + s * 0.18, m.rightEye.y - s * 0.24, s * 0.13);
  }
}
