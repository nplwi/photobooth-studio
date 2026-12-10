import type { NormalizedLandmark } from '@mediapipe/tasks-vision';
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

/** Minimum interval between worker inference dispatches (~22 FPS cap) */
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

interface WorkerFacePayload {
  landmarks: NormalizedLandmark[];
  blendshapes: Record<string, number>;
  transformationMatrix?: number[];
}

class FaceTrackerService {
  private worker: Worker | null = null;
  private status: TrackerStatus = 'idle';
  private initPromise: Promise<boolean> | null = null;
  private activeDelegate: 'GPU' | 'CPU' = 'CPU';
  private lastVideoTime = -1;
  private lastDispatchAtMs = 0;
  private lastInferenceMs = 0;
  private workerBusy = false;
  private isCapturingBitmap = false;
  private hasUnreadResult = false;
  private cachedFaces: TrackedFace[] = [];

  public getStatus(): TrackerStatus {
    return this.status;
  }

  public getDelegate(): 'GPU' | 'CPU' {
    return this.activeDelegate;
  }

  public async init(): Promise<boolean> {
    if (this.status === 'ready' && this.worker) return true;
    if (this.initPromise) return this.initPromise;

    this.status = 'loading';
    this.initPromise = new Promise<boolean>((resolve) => {
      try {
        const worker = new Worker('/faceWorker.js');
        this.worker = worker;

        worker.onmessage = (event: MessageEvent) => {
          const msg = event.data;
          if (!msg || !msg.type) return;

          if (msg.type === 'ready') {
            this.activeDelegate = msg.delegate === 'GPU' ? 'GPU' : 'CPU';
            this.status = 'ready';
            resolve(true);
            return;
          }

          if (msg.type === 'error') {
            console.warn('[FaceTracker] Worker init failed:', msg.message);
            this.status = 'error';
            this.initPromise = null;
            resolve(false);
            return;
          }

          if (msg.type === 'result') {
            this.workerBusy = false;
            this.lastInferenceMs = Number(msg.inferenceMs ?? 0);
            const rawFaces = (msg.faces as WorkerFacePayload[]) ?? [];
            this.cachedFaces = rawFaces.map((f) => ({
              landmarks: f.landmarks,
              blendshapes: f.blendshapes,
              transformationMatrix: f.transformationMatrix,
              pose: f.transformationMatrix
                ? extractPoseFromMatrix(f.transformationMatrix)
                : undefined,
            }));
            this.hasUnreadResult = true;
          }
        };

        worker.onerror = (err) => {
          console.warn('[FaceTracker] Worker error:', err);
          this.workerBusy = false;
          if (this.status === 'loading') {
            this.status = 'error';
            this.initPromise = null;
            resolve(false);
          }
        };

        worker.postMessage({
          type: 'init',
          preferGpu: isMobileDevice(),
        });
      } catch (err) {
        console.warn('[FaceTracker] Failed to spawn worker:', err);
        this.status = 'error';
        this.initPromise = null;
        resolve(false);
      }
    });

    return this.initPromise;
  }

  /**
   * Non-blocking: immediately returns the latest detected faces from the Web Worker
   * and asynchronously dispatches a resized 480px ImageBitmap when the worker is idle.
   */
  public detectForVideo(
    video: HTMLVideoElement,
    timestampMs: number
  ): { faces: TrackedFace[]; ranInference: boolean; inferenceMs: number } {
    const ranInference = this.hasUnreadResult;
    const inferenceMs = ranInference ? this.lastInferenceMs : 0;
    if (ranInference) {
      this.hasUnreadResult = false;
    }

    if (
      this.status !== 'ready' ||
      !this.worker ||
      this.workerBusy ||
      this.isCapturingBitmap ||
      video.readyState < 2 ||
      video.videoWidth === 0 ||
      video.videoHeight === 0
    ) {
      return { faces: this.cachedFaces, ranInference, inferenceMs };
    }

    const requiredInterval = Math.max(
      MIN_INFERENCE_INTERVAL_MS,
      this.lastInferenceMs * 1.25
    );
    if (timestampMs - this.lastDispatchAtMs < requiredInterval) {
      return { faces: this.cachedFaces, ranInference, inferenceMs };
    }

    if (video.currentTime === this.lastVideoTime) {
      return { faces: this.cachedFaces, ranInference, inferenceMs };
    }
    this.lastVideoTime = video.currentTime;
    this.lastDispatchAtMs = timestampMs;
    this.isCapturingBitmap = true;

    const maxInferW = 480;
    const scale = Math.min(1, maxInferW / video.videoWidth);
    const iw = Math.max(160, Math.round(video.videoWidth * scale));
    const ih = Math.max(120, Math.round(video.videoHeight * scale));

    createImageBitmap(video, {
      resizeWidth: iw,
      resizeHeight: ih,
      resizeQuality: 'low',
    })
      .then((bitmap) => {
        if (!this.worker || this.status !== 'ready') {
          bitmap.close();
          return;
        }
        this.workerBusy = true;
        this.worker.postMessage(
          { type: 'detect', bitmap, timestampMs },
          [bitmap]
        );
      })
      .catch(() => {
        // Ignore transient video frame decode errors
      })
      .finally(() => {
        this.isCapturingBitmap = false;
      });

    return { faces: this.cachedFaces, ranInference, inferenceMs };
  }

  public resetCache() {
    this.lastVideoTime = -1;
    this.lastDispatchAtMs = 0;
    this.workerBusy = false;
    this.hasUnreadResult = false;
    this.cachedFaces = [];
  }
}

export const faceTracker = new FaceTrackerService();
