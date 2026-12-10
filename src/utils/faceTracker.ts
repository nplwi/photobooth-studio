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

/** Minimum interval between MediaPipe inferences (~22 FPS cap) to prevent main-thread starvation */
const MIN_INFERENCE_INTERVAL_MS = 45;

function isMobileDevice(): boolean {
  if (typeof navigator === 'undefined') return false;
  return /Mobi|Android|iPhone|iPad|iPod/i.test(navigator.userAgent);
}

function clampUnit(v: number): number {
  return v < -1 ? -1 : v > 1 ? 1 : v;
}

/**
 * Extracts 3D head pose (yaw, pitch, roll in radians) from MediaPipe's
 * 4x4 column-major facial transformation matrix.
 */
export function extractPoseFromMatrix(matrix: number[] | Float32Array): HeadPose3D | undefined {
  if (!matrix || matrix.length < 16) return undefined;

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
  private visionResolver: Awaited<ReturnType<typeof FilesetResolver.forVisionTasks>> | null = null;
  private status: TrackerStatus = 'idle';
  private initPromise: Promise<boolean> | null = null;
  private activeDelegate: 'GPU' | 'CPU' = 'GPU';
  private lastVideoTime = -1;
  private lastTimestampMs = 0;
  private lastInferenceAtMs = 0;
  private lastInferenceDurationMs = 0;
  private isInferring = false;
  private consecutiveErrors = 0;
  private slowGpuFrames = 0;
  private inferCanvas: HTMLCanvasElement | null = null;
  private inferCtx: CanvasRenderingContext2D | null = null;
  private cachedFaces: TrackedFace[] = [];

  public getStatus(): TrackerStatus {
    return this.status;
  }

  public getDelegate(): 'GPU' | 'CPU' {
    return this.activeDelegate;
  }

  private async createLandmarker(delegate: 'GPU' | 'CPU'): Promise<FaceLandmarker> {
    if (!this.visionResolver) {
      this.visionResolver = await FilesetResolver.forVisionTasks(WASM_CDN);
    }
    return FaceLandmarker.createFromOptions(this.visionResolver, {
      baseOptions: {
        modelAssetPath: MODEL_URL,
        delegate,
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

  public async init(): Promise<boolean> {
    if (this.status === 'ready' && this.landmarker) return true;
    if (this.initPromise) return this.initPromise;

    this.status = 'loading';
    this.initPromise = (async () => {
      try {
        // Desktop Chrome/Edge on Windows frequently stalls or deadlocks inside MediaPipe's
        // WebGL GPU delegate (ANGLE/D3D11 readPixels). Use CPU XNNPACK WASM on desktop for
        // non-blocking reliability, and try GPU first on mobile devices.
        const preferGpu = isMobileDevice();
        if (preferGpu) {
          try {
            this.landmarker = await this.createLandmarker('GPU');
            this.activeDelegate = 'GPU';
          } catch {
            this.landmarker = await this.createLandmarker('CPU');
            this.activeDelegate = 'CPU';
          }
        } else {
          this.landmarker = await this.createLandmarker('CPU');
          this.activeDelegate = 'CPU';
        }
        this.consecutiveErrors = 0;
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

  private fallbackToCpu() {
    if (this.activeDelegate === 'CPU') return;
    this.activeDelegate = 'CPU';
    this.status = 'loading';
    this.landmarker?.close();
    this.landmarker = null;
    this.initPromise = this.createLandmarker('CPU')
      .then((lm) => {
        this.landmarker = lm;
        this.consecutiveErrors = 0;
        this.status = 'ready';
        return true;
      })
      .catch(() => {
        this.status = 'error';
        return false;
      });
  }

  public detectForVideo(
    video: HTMLVideoElement,
    timestampMs: number
  ): { faces: TrackedFace[]; ranInference: boolean; inferenceMs: number } {
    if (
      this.status !== 'ready' ||
      !this.landmarker ||
      this.isInferring ||
      video.readyState < 2 ||
      video.videoWidth === 0 ||
      video.videoHeight === 0
    ) {
      return { faces: this.cachedFaces, ranInference: false, inferenceMs: 0 };
    }

    // Adaptive cooldown: cap inference at ~22 FPS and back off if inference is slow
    // so desktop main thread always has idle time for UI events and rendering.
    const requiredInterval = Math.max(
      MIN_INFERENCE_INTERVAL_MS,
      this.lastInferenceDurationMs * 1.6
    );
    if (timestampMs - this.lastInferenceAtMs < requiredInterval) {
      return { faces: this.cachedFaces, ranInference: false, inferenceMs: 0 };
    }

    if (video.currentTime === this.lastVideoTime) {
      return { faces: this.cachedFaces, ranInference: false, inferenceMs: 0 };
    }
    this.lastVideoTime = video.currentTime;

    // MediaPipe requires strictly monotonically increasing integer timestamps
    const intTs = Math.round(timestampMs);
    const monoTs = intTs > this.lastTimestampMs ? intTs : this.lastTimestampMs + 1;
    this.lastTimestampMs = monoTs;
    this.lastInferenceAtMs = timestampMs;

    this.isInferring = true;
    const t0 = performance.now();
    try {
      // Downscale video frame to max 480px wide before MediaPipe upload/inference.
      // Eliminates 1280x720/1080p desktop texture upload & readPixels stalls while
      // preserving normalized 0..1 landmark accuracy.
      const maxInferW = 480;
      const scale = Math.min(1, maxInferW / video.videoWidth);
      const iw = Math.max(160, Math.round(video.videoWidth * scale));
      const ih = Math.max(120, Math.round(video.videoHeight * scale));

      if (!this.inferCanvas) {
        this.inferCanvas = document.createElement('canvas');
        this.inferCtx = this.inferCanvas.getContext('2d', { alpha: false });
      }
      if (this.inferCanvas.width !== iw || this.inferCanvas.height !== ih) {
        this.inferCanvas.width = iw;
        this.inferCanvas.height = ih;
      }

      let source: TexImageSource = video;
      if (this.inferCtx) {
        this.inferCtx.drawImage(video, 0, 0, iw, ih);
        source = this.inferCanvas;
      }

      const result: FaceLandmarkerResult = this.landmarker.detectForVideo(
        source,
        monoTs
      );
      const elapsed = performance.now() - t0;
      this.lastInferenceDurationMs = elapsed;
      this.consecutiveErrors = 0;

      // If Windows/Desktop GPU delegate stalls >120ms repeatedly, auto-switch to CPU SIMD WASM
      if (this.activeDelegate === 'GPU') {
        if (elapsed > 120) {
          this.slowGpuFrames += 1;
          if (this.slowGpuFrames >= 3) {
            this.slowGpuFrames = 0;
            this.fallbackToCpu();
          }
        } else {
          this.slowGpuFrames = 0;
        }
      }

      const faces: TrackedFace[] = [];
      const count = result.faceLandmarks?.length ?? 0;

      for (let i = 0; i < count; i++) {
        const landmarks = result.faceLandmarks[i];
        const blendshapes: Record<string, number> = {};
        const cats = result.faceBlendshapes?.[i]?.categories;
        if (cats) {
          for (let j = 0; j < cats.length; j++) {
            blendshapes[cats[j].categoryName] = cats[j].score;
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
      return { faces, ranInference: true, inferenceMs: elapsed };
    } catch {
      this.consecutiveErrors += 1;
      if (this.consecutiveErrors >= 3 && this.activeDelegate === 'GPU') {
        this.fallbackToCpu();
      }
      return {
        faces: this.cachedFaces,
        ranInference: false,
        inferenceMs: performance.now() - t0,
      };
    } finally {
      this.isInferring = false;
    }
  }

  public resetCache() {
    this.lastVideoTime = -1;
    this.lastInferenceAtMs = 0;
    this.lastInferenceDurationMs = 0;
    this.cachedFaces = [];
  }
}

export const faceTracker = new FaceTrackerService();
