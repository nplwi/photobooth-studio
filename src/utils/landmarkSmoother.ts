import type { NormalizedLandmark } from '@mediapipe/tasks-vision';
import type { HeadPose3D, SmoothingPreset } from '../types';
import type { TrackedFace } from './faceTracker';

interface OneEuroConfig {
  minCutoff: number;
  beta: number;
  dCutoff: number;
}

const PRESET_LANDMARK_CONFIG: Record<Exclude<SmoothingPreset, 'off'>, OneEuroConfig> = {
  balanced: { minCutoff: 1.45, beta: 0.045, dCutoff: 1.0 },
  smooth: { minCutoff: 0.65, beta: 0.015, dCutoff: 1.0 },
};

const PRESET_POSE_CONFIG: Record<Exclude<SmoothingPreset, 'off'>, OneEuroConfig> = {
  balanced: { minCutoff: 1.8, beta: 0.06, dCutoff: 1.0 },
  smooth: { minCutoff: 0.75, beta: 0.02, dCutoff: 1.0 },
};

function smoothingFactor(te: number, cutoff: number): number {
  const r = 2 * Math.PI * cutoff * te;
  return r / (r + 1);
}

/**
 * Scalar One-Euro Filter (Casiez et al., 2012):
 * Suppresses high-frequency jitter during stillness while staying responsive
 * on rapid motion via speed-adaptive cutoff frequency.
 */
export class OneEuroFilter {
  private lastTimeSec: number | null = null;
  private xPrev = 0;
  private dxPrev = 0;

  public reset() {
    this.lastTimeSec = null;
    this.xPrev = 0;
    this.dxPrev = 0;
  }

  public filter(value: number, timestampMs: number, cfg: OneEuroConfig): number {
    const tSec = timestampMs * 0.001;
    if (this.lastTimeSec === null) {
      this.lastTimeSec = tSec;
      this.xPrev = value;
      this.dxPrev = 0;
      return value;
    }

    const te = Math.max(1e-4, Math.min(0.25, tSec - this.lastTimeSec));
    this.lastTimeSec = tSec;

    const dx = (value - this.xPrev) / te;
    const aD = smoothingFactor(te, cfg.dCutoff);
    const dxHat = aD * dx + (1 - aD) * this.dxPrev;

    const cutoff = cfg.minCutoff + cfg.beta * Math.abs(dxHat);
    const a = smoothingFactor(te, cutoff);
    const xHat = a * value + (1 - a) * this.xPrev;

    this.xPrev = xHat;
    this.dxPrev = dxHat;
    return xHat;
  }
}

interface FaceFilterBank {
  lastAnchorX: number;
  lastAnchorY: number;
  landmarks: Array<{ x: OneEuroFilter; y: OneEuroFilter; z: OneEuroFilter }>;
  smoothedLandmarks: NormalizedLandmark[];
  pose: { yaw: OneEuroFilter; pitch: OneEuroFilter; roll: OneEuroFilter };
  blendshapes: Record<string, OneEuroFilter>;
}

function createFaceFilterBank(landmarkCount: number): FaceFilterBank {
  const landmarks: FaceFilterBank['landmarks'] = new Array(landmarkCount);
  const smoothedLandmarks: NormalizedLandmark[] = new Array(landmarkCount);
  for (let i = 0; i < landmarkCount; i++) {
    landmarks[i] = {
      x: new OneEuroFilter(),
      y: new OneEuroFilter(),
      z: new OneEuroFilter(),
    };
    smoothedLandmarks[i] = { x: 0, y: 0, z: 0, visibility: 1 };
  }
  return {
    lastAnchorX: -1,
    lastAnchorY: -1,
    landmarks,
    smoothedLandmarks,
    pose: {
      yaw: new OneEuroFilter(),
      pitch: new OneEuroFilter(),
      roll: new OneEuroFilter(),
    },
    blendshapes: {},
  };
}

/**
 * Per-face temporal smoother for landmarks, 3D head pose, and reactive blendshapes.
 * Automatically resets channels when faces appear/disappear or jump discontinuously.
 */
export class FaceLandmarkSmoother {
  private banks: FaceFilterBank[] = [];
  private lastPreset: SmoothingPreset = 'balanced';

  public reset() {
    this.banks = [];
  }

  public smoothFaces(
    faces: TrackedFace[],
    timestampMs: number,
    preset: SmoothingPreset
  ): TrackedFace[] {
    if (preset === 'off' || faces.length === 0) {
      if (this.lastPreset !== preset || faces.length === 0) {
        this.reset();
      }
      this.lastPreset = preset;
      return faces;
    }

    if (this.lastPreset !== preset) {
      this.reset();
      this.lastPreset = preset;
    }

    // Trim stale filter banks if fewer faces are detected
    if (this.banks.length > faces.length) {
      this.banks.length = faces.length;
    }

    const lmCfg = PRESET_LANDMARK_CONFIG[preset];
    const poseCfg = PRESET_POSE_CONFIG[preset];

    return faces.map((face, faceIdx) => {
      const lm = face.landmarks;
      if (!lm || lm.length === 0) return face;

      const anchor = lm[1] ?? lm[0];
      let bank = this.banks[faceIdx];

      // Reset bank if new face slot, landmark count changed, or face jumped >25% of frame
      if (
        !bank ||
        bank.landmarks.length !== lm.length ||
        (bank.lastAnchorX >= 0 &&
          Math.hypot(anchor.x - bank.lastAnchorX, anchor.y - bank.lastAnchorY) > 0.25)
      ) {
        bank = createFaceFilterBank(lm.length);
        this.banks[faceIdx] = bank;
      }

      bank.lastAnchorX = anchor.x;
      bank.lastAnchorY = anchor.y;

      const smoothedLandmarks = bank.smoothedLandmarks;
      for (let i = 0; i < lm.length; i++) {
        const p = lm[i];
        const f = bank.landmarks[i];
        const out = smoothedLandmarks[i];
        out.x = f.x.filter(p.x, timestampMs, lmCfg);
        out.y = f.y.filter(p.y, timestampMs, lmCfg);
        out.z = f.z.filter(p.z ?? 0, timestampMs, lmCfg);
        out.visibility = p.visibility;
      }

      let smoothedPose: HeadPose3D | undefined = face.pose;
      if (face.pose) {
        smoothedPose = {
          yaw: bank.pose.yaw.filter(face.pose.yaw, timestampMs, poseCfg),
          pitch: bank.pose.pitch.filter(face.pose.pitch, timestampMs, poseCfg),
          roll: bank.pose.roll.filter(face.pose.roll, timestampMs, poseCfg),
          source: face.pose.source,
        };
      }

      const smoothedBlendshapes: Record<string, number> = { ...face.blendshapes };
      for (const key of ['mouthSmileLeft', 'mouthSmileRight', 'jawOpen']) {
        if (typeof face.blendshapes[key] === 'number') {
          if (!bank.blendshapes[key]) {
            bank.blendshapes[key] = new OneEuroFilter();
          }
          smoothedBlendshapes[key] = bank.blendshapes[key].filter(
            face.blendshapes[key],
            timestampMs,
            poseCfg
          );
        }
      }

      return {
        landmarks: smoothedLandmarks,
        blendshapes: smoothedBlendshapes,
        transformationMatrix: face.transformationMatrix,
        pose: smoothedPose,
      };
    });
  }
}

export const landmarkSmoother = new FaceLandmarkSmoother();
