import {
  FaceLandmarker,
  FilesetResolver,
  type FaceLandmarkerResult,
  type NormalizedLandmark,
} from '@mediapipe/tasks-vision';
import type { HeadPose3D } from '../types';

export type TrackerStatus = 'idle' | 'loading' | 'ready' | 'error';

export interface TrackedFace {
  landmarks: NormalizedLandmark[];
  blendshapes: Record<string, number>;
  /** 4x4 column-major facial transformation matrix from MediaPipe FaceLandmarker */
  transformationMatrix?: number[];
  /** 3D head pose (yaw, pitch, roll in radians) derived from transformationMatrix */
  pose?: HeadPose3D;
}

const WASM_CDN =
  'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.22-rc.20250304/wasm';
const MODEL_URL =
  'https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task';

function clampUnit(v: number): number {
  return v < -1 ? -1 : v > 1 ? 1 : v;
}

/**
 * Extracts 3D head pose (yaw, pitch, roll in radians) from MediaPipe's
 * 4x4 column-major facial transformation matrix.
 */
export function extractPoseFromMatrix(matrix: number[] | Float32Array): HeadPose3D | undefined {
  if (!matrix || matrix.length < 16) return undefined;

  // Column-major 3x3 rotation block:
  // col0: m[0], m[1], m[2]
  // col1: m[4], m[5], m[6]
  // col2: m[8], m[9], m[10] (face +Z forward vector)
  const r00 = matrix[0];
  const r10 = matrix[1];
  const r02 = matrix[8];
  const r12 = matrix[9];
  const r22 = matrix[10];

  const yaw = Math.atan2(r02, Math.hypot(r12, r22));
  const pitch = Math.asin(clampUnit(-r12));
  const roll = Math.atan2(r10, r00);

  if (!Number.isFinite(yaw) || !Number.isFinite(pitch) || !Number.isFinite(roll)) {
    return undefined;
  }

  return {
    yaw,
    pitch,
    roll,
    source: 'matrix',
  };
}

class FaceTrackerService {
  private landmarker: FaceLandmarker | null = null;
  private status: TrackerStatus = 'idle';
  private initPromise: Promise<boolean> | null = null;
  private lastVideoTime = -1;
  private cachedFaces: TrackedFace[] = [];

  public getStatus(): TrackerStatus {
    return this.status;
  }

  public async init(): Promise<boolean> {
    if (this.status === 'ready' && this.landmarker) return true;
    if (this.initPromise) return this.initPromise;

    this.status = 'loading';
    this.initPromise = (async () => {
      try {
        const vision = await FilesetResolver.forVisionTasks(WASM_CDN);
        try {
          this.landmarker = await FaceLandmarker.createFromOptions(vision, {
            baseOptions: {
              modelAssetPath: MODEL_URL,
              delegate: 'GPU',
            },
            runningMode: 'VIDEO',
            numFaces: 4,
            outputFaceBlendshapes: true,
            outputFacialTransformationMatrixes: true,
            minFaceDetectionConfidence: 0.45,
            minFacePresenceConfidence: 0.45,
            minTrackingConfidence: 0.45,
          });
        } catch {
          // Graceful CPU fallback when WebGL GPU delegate isn't available
          this.landmarker = await FaceLandmarker.createFromOptions(vision, {
            baseOptions: {
              modelAssetPath: MODEL_URL,
              delegate: 'CPU',
            },
            runningMode: 'VIDEO',
            numFaces: 4,
            outputFaceBlendshapes: true,
            outputFacialTransformationMatrixes: true,
            minFaceDetectionConfidence: 0.45,
            minFacePresenceConfidence: 0.45,
            minTrackingConfidence: 0.45,
          });
        }
        this.status = 'ready';
        return true;
      } catch (err) {
        console.warn('[FaceTracker] MediaPipe FaceLandmarker init failed:', err);
        this.status = 'error';
        this.initPromise = null;
        return false;
      }
    })();

    return this.initPromise;
  }

  public detectForVideo(video: HTMLVideoElement, timestampMs: number): TrackedFace[] {
    if (
      this.status !== 'ready' ||
      !this.landmarker ||
      video.readyState < 2 ||
      video.videoWidth === 0 ||
      video.videoHeight === 0
    ) {
      return [];
    }

    if (video.currentTime === this.lastVideoTime) {
      return this.cachedFaces;
    }
    this.lastVideoTime = video.currentTime;

    try {
      const result: FaceLandmarkerResult = this.landmarker.detectForVideo(
        video,
        timestampMs
      );
      const faces: TrackedFace[] = [];
      const count = result.faceLandmarks?.length ?? 0;

      for (let i = 0; i < count; i++) {
        const landmarks = result.faceLandmarks[i];
        const blendshapes: Record<string, number> = {};
        const cats = result.faceBlendshapes?.[i]?.categories;
        if (cats) {
          for (const cat of cats) {
            blendshapes[cat.categoryName] = cat.score;
          }
        }

        const rawMatrix = result.facialTransformationMatrixes?.[i]?.data;
        const transformationMatrix = rawMatrix ? Array.from(rawMatrix) : undefined;
        const pose = transformationMatrix
          ? extractPoseFromMatrix(transformationMatrix)
          : undefined;

        faces.push({
          landmarks,
          blendshapes,
          transformationMatrix,
          pose,
        });
      }
      this.cachedFaces = faces;
      return faces;
    } catch {
      return this.cachedFaces;
    }
  }

  public resetCache() {
    this.lastVideoTime = -1;
    this.cachedFaces = [];
  }
}

export const faceTracker = new FaceTrackerService();
