/* Classic Web Worker for MediaPipe FaceLandmarker (keeps main UI thread 100% non-blocking) */
const MP_BUNDLE_URL =
  'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.22-rc.20250304/vision_bundle.mjs';
const WASM_CDN =
  'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.22-rc.20250304/wasm';
const MODEL_URL =
  'https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task';

let landmarker = null;
let lastTimestampMs = 0;

async function initLandmarker(preferGpu) {
  const mp = await import(/* @vite-ignore */ MP_BUNDLE_URL);
  const vision = await mp.FilesetResolver.forVisionTasks(WASM_CDN);

  const create = (delegate) =>
    mp.FaceLandmarker.createFromOptions(vision, {
      baseOptions: {
        modelAssetPath: MODEL_URL,
        delegate,
      },
      runningMode: 'VIDEO',
      numFaces: 2,
      outputFaceBlendshapes: true,
      outputFacialTransformationMatrixes: true,
      minFaceDetectionConfidence: 0.45,
      minFacePresenceConfidence: 0.45,
      minTrackingConfidence: 0.45,
    });

  let activeDelegate = 'CPU';
  if (preferGpu) {
    try {
      landmarker = await create('GPU');
      activeDelegate = 'GPU';
    } catch {
      landmarker = await create('CPU');
      activeDelegate = 'CPU';
    }
  } else {
    landmarker = await create('CPU');
    activeDelegate = 'CPU';
  }

  return activeDelegate;
}

self.onmessage = async (event) => {
  const msg = event.data;
  if (!msg || !msg.type) return;

  if (msg.type === 'init') {
    try {
      const delegate = await initLandmarker(Boolean(msg.preferGpu));
      self.postMessage({ type: 'ready', delegate });
    } catch (err) {
      self.postMessage({
        type: 'error',
        message: err && err.message ? err.message : 'Worker init failed',
      });
    }
    return;
  }

  if (msg.type === 'detect') {
    const bitmap = msg.bitmap;
    if (!landmarker || !bitmap) {
      if (bitmap && typeof bitmap.close === 'function') bitmap.close();
      self.postMessage({ type: 'result', faces: [], inferenceMs: 0 });
      return;
    }

    const intTs = Math.round(msg.timestampMs || performance.now());
    const monoTs = intTs > lastTimestampMs ? intTs : lastTimestampMs + 1;
    lastTimestampMs = monoTs;

    const t0 = performance.now();
    try {
      const result = landmarker.detectForVideo(bitmap, monoTs);
      const inferenceMs = performance.now() - t0;
      const count = result.faceLandmarks ? result.faceLandmarks.length : 0;
      const faces = [];

      for (let i = 0; i < count; i++) {
        const landmarks = result.faceLandmarks[i];
        const blendshapes = {};
        const cats =
          result.faceBlendshapes &&
          result.faceBlendshapes[i] &&
          result.faceBlendshapes[i].categories;
        if (cats) {
          for (let j = 0; j < cats.length; j++) {
            blendshapes[cats[j].categoryName] = cats[j].score;
          }
        }
        const rawMatrix =
          result.facialTransformationMatrixes &&
          result.facialTransformationMatrixes[i] &&
          result.facialTransformationMatrixes[i].data;
        faces.push({
          landmarks,
          blendshapes,
          transformationMatrix: rawMatrix ? Array.from(rawMatrix) : undefined,
        });
      }

      self.postMessage({ type: 'result', faces, inferenceMs });
    } catch {
      self.postMessage({
        type: 'result',
        faces: [],
        inferenceMs: performance.now() - t0,
      });
    } finally {
      if (typeof bitmap.close === 'function') {
        bitmap.close();
      }
    }
  }
};
