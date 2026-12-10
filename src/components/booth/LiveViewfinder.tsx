import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  Camera,
  Check,
  Cpu,
  Download,
  FlipHorizontal2,
  Grid,
  ImagePlus,
  RotateCcw,
  Sliders,
  Sparkles,
  Timer,
  Wand2,
} from 'lucide-react';
import { AR_EFFECTS, AR_EFFECT_MAP, type ArCategory } from '../../data/arEffects';
import { FILM_FILTERS, FILM_FILTER_MAP } from '../../data/filters';
import { STRIP_TEMPLATES, STRIP_TEMPLATE_MAP } from '../../data/strips';
import type {
  ArEffectId,
  CapturedShot,
  CountdownDuration,
  FilterId,
  HeadPose3D,
  SmoothingPreset,
  StripTemplateId,
} from '../../types';
import { getFacePoseSummary, renderArEffects } from '../../utils/arRenderer';
import { cvTelemetry, type TelemetrySummary } from '../../utils/cvTelemetry';
import { faceTracker, type TrackedFace, type TrackerStatus } from '../../utils/faceTracker';
import { landmarkSmoother } from '../../utils/landmarkSmoother';
import { renderSimulatedCameraFrame } from '../../utils/simulatedCamera';
import { soundEngine } from '../../utils/soundEffects';
import { renderSingleFilteredPhoto } from '../../utils/stripRenderer';

interface LiveViewfinderProps {
  stream: MediaStream | null;
  cameraError: string | null;
  useSimulator: boolean;
  onRequestRealCamera: () => Promise<void>;
  onSwitchToSimulator: () => void;
  templateId: StripTemplateId;
  onChangeTemplate: (id: StripTemplateId) => void;
  activeFilterId: FilterId;
  onChangeFilter: (id: FilterId) => void;
  activeArEffectId: ArEffectId;
  onChangeArEffect: (id: ArEffectId) => void;
  perShotMode: boolean;
  onTogglePerShotMode: () => void;
  shots: Array<CapturedShot | null>;
  onCaptureSlot: (slotIndex: number, shot: CapturedShot) => void;
  onClearAllShots: () => void;
  onProceedToWorkbench: () => void;
}

type ConsoleTab = 'layout' | 'ar' | 'filters';

export function LiveViewfinder({
  stream,
  cameraError,
  useSimulator,
  onRequestRealCamera,
  onSwitchToSimulator,
  templateId,
  onChangeTemplate,
  activeFilterId,
  onChangeFilter,
  activeArEffectId,
  onChangeArEffect,
  perShotMode,
  onTogglePerShotMode,
  shots,
  onCaptureSlot,
  onClearAllShots,
  onProceedToWorkbench,
}: LiveViewfinderProps) {
  const template = STRIP_TEMPLATE_MAP[templateId];
  const filterSpec = FILM_FILTER_MAP[activeFilterId];
  const arSpec = AR_EFFECT_MAP[activeArEffectId];

  const [consoleTab, setConsoleTab] = useState<ConsoleTab>('ar');
  const [arCategoryFilter, setArCategoryFilter] = useState<'All' | ArCategory>('All');
  const [countdownDuration, setCountdownDuration] = useState<CountdownDuration>(3);
  const [countdownValue, setCountdownValue] = useState<number | null>(null);
  const [isAutoSequence, setIsAutoSequence] = useState(true);
  const [isSequenceRunning, setIsSequenceRunning] = useState(false);
  const [mirrored, setMirrored] = useState(true);
  const [flashKey, setFlashKey] = useState(0);
  const [showFlash, setShowFlash] = useState(false);
  const [trackerStatus, setTrackerStatus] = useState<TrackerStatus>(
    faceTracker.getStatus()
  );
  const [faceCount, setFaceCount] = useState(0);
  const [simExpression, setSimExpression] = useState<'auto' | 'smile' | 'surprised'>('auto');
  const [smoothingPreset, setSmoothingPreset] = useState<SmoothingPreset>('balanced');
  const [showCvHud, setShowCvHud] = useState(false);
  const [telemetrySummary, setTelemetrySummary] = useState<TelemetrySummary>(() =>
    cvTelemetry.getSummary()
  );
  const [livePose, setLivePose] = useState<HeadPose3D | null>(null);

  // Determine active target slot (either explicitly selected for Retake, or first empty slot)
  const firstEmptySlot = useMemo(() => {
    const idx = shots.findIndex((s) => s === null);
    return idx === -1 ? template.shotCount - 1 : idx;
  }, [shots, template.shotCount]);

  const [selectedSlotIndex, setSelectedSlotIndex] = useState<number | null>(null);
  const targetSlot =
    selectedSlotIndex !== null && selectedSlotIndex < template.shotCount
      ? selectedSlotIndex
      : firstEmptySlot;

  const capturedCount = useMemo(
    () => shots.slice(0, template.shotCount).filter(Boolean).length,
    [shots, template.shotCount]
  );
  const allCaptured = capturedCount >= template.shotCount;

  // Video & Canvas Refs
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const simCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const overlayCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const uploadSlotInputRef = useRef<HTMLInputElement | null>(null);

  // Refs for RAF loop to avoid stale closures
  const activeArRef = useRef(activeArEffectId);
  activeArRef.current = activeArEffectId;
  const activeFilterRef = useRef(activeFilterId);
  activeFilterRef.current = activeFilterId;
  const mirroredRef = useRef(mirrored);
  mirroredRef.current = mirrored;
  const simExprRef = useRef(simExpression);
  simExprRef.current = simExpression;
  const smoothingRef = useRef(smoothingPreset);
  smoothingRef.current = smoothingPreset;
  const showCvHudRef = useRef(showCvHud);
  showCvHudRef.current = showCvHud;
  const isSequenceRunningRef = useRef(isSequenceRunning);
  isSequenceRunningRef.current = isSequenceRunning;
  const isEncodingBufferRef = useRef(false);
  const videoResRef = useRef('960x720');

  // Latest detected faces for capture compositing
  const latestFacesRef = useRef<TrackedFace[]>([]);
  // 1.5s Pre-Shutter Motion Ring Buffer (~12 frames at 125ms interval)
  const motionBufferRef = useRef<string[]>([]);
  const bufferCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const lastBufferCaptureRef = useRef<number>(0);

  // Timer cancellation ref
  const countdownTimerRef = useRef<number | null>(null);
  const sequenceAbortRef = useRef(false);

  // Attach MediaStream to <video>
  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    if (stream && !useSimulator) {
      video.srcObject = stream;
      video.play().catch(() => {});
    } else {
      video.srcObject = null;
    }
  }, [stream, useSimulator]);

  // Initialize MediaPipe FaceLandmarker when using real camera
  useEffect(() => {
    if (useSimulator || !stream) return;
    let cancelled = false;
    setTrackerStatus('loading');
    faceTracker.init().then((ok) => {
      if (!cancelled) {
        setTrackerStatus(ok ? 'ready' : 'error');
      }
    });
    return () => {
      cancelled = true;
    };
  }, [useSimulator, stream]);

  // Helper to composite current camera/sim frame + AR overlay onto a target canvas
  const compositeCurrentFrame = useCallback(
    (targetCanvas: HTMLCanvasElement, maxWidth: number): boolean => {
      const overlay = overlayCanvasRef.current;
      let srcW = 960;
      let srcH = 720;
      let source: CanvasImageSource | null = null;
      let shouldMirrorSource = false;

      if (useSimulator) {
        const sim = simCanvasRef.current;
        if (!sim) return false;
        source = sim;
        srcW = sim.width;
        srcH = sim.height;
        shouldMirrorSource = false;
      } else {
        const video = videoRef.current;
        if (!video || video.readyState < 2 || video.videoWidth === 0) return false;
        source = video;
        srcW = video.videoWidth;
        srcH = video.videoHeight;
        shouldMirrorSource = mirroredRef.current;
      }

      const scale = Math.min(1, maxWidth / srcW);
      const outW = Math.max(1, Math.round(srcW * scale));
      const outH = Math.max(1, Math.round(srcH * scale));
      targetCanvas.width = outW;
      targetCanvas.height = outH;
      const ctx = targetCanvas.getContext('2d');
      if (!ctx) return false;

      // 1. Draw video/simulator frame (mirrored if enabled)
      ctx.save();
      if (shouldMirrorSource) {
        ctx.translate(outW, 0);
        ctx.scale(-1, 1);
      }
      ctx.drawImage(source, 0, 0, outW, outH);
      ctx.restore();

      // 2. Draw AR overlay on top
      if (overlay && overlay.width > 0 && overlay.height > 0) {
        ctx.drawImage(overlay, 0, 0, outW, outH);
      }

      return true;
    },
    [useSimulator]
  );

  // 60 FPS Render & Paced AR Tracking Loop + Temporal Smoothing + CV Telemetry + Async Countdown Motion Buffer
  useEffect(() => {
    let rafId = 0;
    let lastUiReport = 0;
    let disposed = false;

    landmarkSmoother.reset();
    cvTelemetry.reset();
    faceTracker.resetCache();

    if (!bufferCanvasRef.current) {
      bufferCanvasRef.current = document.createElement('canvas');
    }

    const overlayEl = overlayCanvasRef.current;
    const handleContextLost = (e: Event) => {
      e.preventDefault();
      faceTracker.resetCache();
      landmarkSmoother.reset();
    };
    overlayEl?.addEventListener('webglcontextlost', handleContextLost);

    let cachedOverlayCtx: CanvasRenderingContext2D | null = null;
    let cachedSimCtx: CanvasRenderingContext2D | null = null;

    const tick = (now: number) => {
      if (disposed) return;

      const overlay = overlayCanvasRef.current;
      if (overlay) {
        let w = 960;
        let h = 720;
        let rawFaces: TrackedFace[] = [];
        let inferenceMs = 0;
        let arRenderMs = 0;
        let hasFreshDetections = false;
        const shouldTrack = activeArRef.current !== 'none' || showCvHudRef.current;

        if (useSimulator) {
          const simCanvas = simCanvasRef.current;
          if (simCanvas) {
            if (simCanvas.width !== 960 || simCanvas.height !== 720) {
              simCanvas.width = 960;
              simCanvas.height = 720;
              cachedSimCtx = null;
            }
            if (!cachedSimCtx) {
              cachedSimCtx = simCanvas.getContext('2d');
            }
            if (cachedSimCtx) {
              const t0 = performance.now();
              rawFaces = renderSimulatedCameraFrame(
                cachedSimCtx,
                simCanvas.width,
                simCanvas.height,
                now,
                simExprRef.current
              );
              inferenceMs = performance.now() - t0;
              hasFreshDetections = true;
            }
            w = simCanvas.width;
            h = simCanvas.height;
          }
        } else {
          const video = videoRef.current;
          if (video && video.readyState >= 2 && video.videoWidth > 0) {
            w = video.videoWidth;
            h = video.videoHeight;
            if (shouldTrack) {
              const res = faceTracker.detectForVideo(video, now);
              rawFaces = res.faces;
              hasFreshDetections = res.ranInference;
              inferenceMs = res.inferenceMs;
            }
          }
        }

        const nextRes = `${w}x${h}`;
        if (videoResRef.current !== nextRes) {
          videoResRef.current = nextRes;
        }

        if (overlay.width !== w || overlay.height !== h) {
          overlay.width = w;
          overlay.height = h;
          cachedOverlayCtx = null;
        }
        if (!cachedOverlayCtx) {
          cachedOverlayCtx = overlay.getContext('2d');
        }

        const effectiveMirrored = useSimulator ? true : mirroredRef.current;
        const smoothedFaces = hasFreshDetections
          ? landmarkSmoother.smoothFaces(rawFaces, now, smoothingRef.current)
          : latestFacesRef.current;

        if (cachedOverlayCtx) {
          if (activeArRef.current === 'none') {
            cachedOverlayCtx.clearRect(0, 0, w, h);
          } else if (
            hasFreshDetections ||
            activeArRef.current === 'bunny-ears' ||
            activeArRef.current === 'halo-horns' ||
            activeArRef.current === 'comic-reactive'
          ) {
            cachedOverlayCtx.clearRect(0, 0, w, h);
            if (smoothedFaces.length > 0) {
              const tRender0 = performance.now();
              renderArEffects(
                cachedOverlayCtx,
                smoothedFaces,
                activeArRef.current,
                w,
                h,
                effectiveMirrored,
                now
              );
              arRenderMs = performance.now() - tRender0;
            }
          }
        }

        const primaryPose =
          smoothedFaces.length > 0
            ? getFacePoseSummary(smoothedFaces[0], w, h, effectiveMirrored)
            : null;

        if (shouldTrack && (hasFreshDetections || arRenderMs > 0)) {
          cvTelemetry.recordFrame({
            nowMs: now,
            inferenceMs,
            arRenderMs,
            faceCount: smoothedFaces.length,
            poseSource: primaryPose ? primaryPose.source : 'none',
          });
        }

        latestFacesRef.current = smoothedFaces;
        if (now - lastUiReport > 280) {
          lastUiReport = now;
          setFaceCount(smoothedFaces.length);
          if (showCvHudRef.current) {
            setTelemetrySummary(cvTelemetry.getSummary());
            setLivePose(primaryPose);
          }
        }

        // Async motion-buffer capture ONLY while countdown sequence is active (zero idle readbacks)
        if (
          isSequenceRunningRef.current &&
          !isEncodingBufferRef.current &&
          now - lastBufferCaptureRef.current >= 150 &&
          bufferCanvasRef.current
        ) {
          lastBufferCaptureRef.current = now;
          const ok = compositeCurrentFrame(bufferCanvasRef.current, 320);
          if (ok) {
            isEncodingBufferRef.current = true;
            bufferCanvasRef.current.toBlob(
              (blob) => {
                if (!blob || disposed) {
                  isEncodingBufferRef.current = false;
                  return;
                }
                const reader = new FileReader();
                reader.onloadend = () => {
                  if (!disposed && typeof reader.result === 'string') {
                    const buf = motionBufferRef.current;
                    buf.push(reader.result);
                    if (buf.length > 10) buf.shift();
                  }
                  isEncodingBufferRef.current = false;
                };
                reader.onerror = () => {
                  isEncodingBufferRef.current = false;
                };
                reader.readAsDataURL(blob);
              },
              'image/jpeg',
              0.68
            );
          }
        }
      }

      if (!disposed) {
        rafId = requestAnimationFrame(tick);
      }
    };

    rafId = requestAnimationFrame(tick);
    return () => {
      disposed = true;
      cancelAnimationFrame(rafId);
      overlayEl?.removeEventListener('webglcontextlost', handleContextLost);
    };
  }, [useSimulator, compositeCurrentFrame]);

  // Cleanup any running countdown on unmount
  useEffect(() => {
    return () => {
      sequenceAbortRef.current = true;
      if (countdownTimerRef.current) {
        window.clearTimeout(countdownTimerRef.current);
      }
    };
  }, []);

  // Capture a single frame into `slotIdx`
  const executeShutterCapture = useCallback(
    async (slotIdx: number) => {
      soundEngine.playShutterClick();
      setShowFlash(true);
      setFlashKey((k) => k + 1);
      window.setTimeout(() => setShowFlash(false), 400);

      const captureCanvas = document.createElement('canvas');
      const ok = compositeCurrentFrame(captureCanvas, 1280);
      if (!ok) return;

      const rawDataUrl = captureCanvas.toDataURL('image/jpeg', 0.94);
      const currentFilter = activeFilterRef.current;
      const currentAr = activeArRef.current;
      const previewDataUrl = await renderSingleFilteredPhoto(
        rawDataUrl,
        currentFilter,
        520
      );

      // Snapshot the 1.5s pre-shutter motion ring buffer + final frame
      const motionFrames = [...motionBufferRef.current, rawDataUrl];

      const shot: CapturedShot = {
        id: `shot-${Date.now()}-${slotIdx}`,
        slotIndex: slotIdx,
        rawDataUrl,
        previewDataUrl,
        motionFrames,
        filterId: currentFilter,
        arEffectId: currentAr,
        timestamp: Date.now(),
      };

      onCaptureSlot(slotIdx, shot);
    },
    [compositeCurrentFrame, onCaptureSlot]
  );

  // Run countdown promise for one shot
  const runSingleCountdown = useCallback(
    (seconds: number): Promise<boolean> => {
      return new Promise((resolve) => {
        let remaining = seconds;
        setCountdownValue(remaining);
        soundEngine.playCountdownBeep(remaining === 1);

        const step = () => {
          if (sequenceAbortRef.current) {
            setCountdownValue(null);
            resolve(false);
            return;
          }
          remaining -= 1;
          if (remaining <= 0) {
            setCountdownValue(null);
            resolve(true);
          } else {
            setCountdownValue(remaining);
            soundEngine.playCountdownBeep(remaining === 1);
            countdownTimerRef.current = window.setTimeout(step, 1000);
          }
        };

        countdownTimerRef.current = window.setTimeout(step, 1000);
      });
    },
    []
  );

  // Main Shutter Trigger: handles single-slot retake, per-shot mode, or full auto-sequence
  const handleShutterPress = async () => {
    if (isSequenceRunning) {
      // Cancel active countdown
      sequenceAbortRef.current = true;
      isSequenceRunningRef.current = false;
      if (countdownTimerRef.current) window.clearTimeout(countdownTimerRef.current);
      setIsSequenceRunning(false);
      setCountdownValue(null);
      soundEngine.playSwitchClick();
      return;
    }

    sequenceAbortRef.current = false;
    isSequenceRunningRef.current = true;
    motionBufferRef.current = [];
    setIsSequenceRunning(true);

    // If user explicitly selected a slot to retake, OR Per-Shot Effect Mode is ON, OR Auto-Sequence is OFF -> shoot 1 frame
    const isRetake = selectedSlotIndex !== null;
    const singleShotOnly = isRetake || perShotMode || !isAutoSequence;

    if (singleShotOnly) {
      const ok = await runSingleCountdown(countdownDuration);
      if (ok && !sequenceAbortRef.current) {
        await executeShutterCapture(targetSlot);
        if (isRetake) {
          setSelectedSlotIndex(null);
        }
      }
      setIsSequenceRunning(false);
      return;
    }

    // Auto-sequence: fill remaining empty slots (or re-shoot from slot 0 if strip was full)
    const slotsToShoot: number[] = [];
    for (let i = 0; i < template.shotCount; i++) {
      if (!shots[i]) slotsToShoot.push(i);
    }
    if (slotsToShoot.length === 0) {
      for (let i = 0; i < template.shotCount; i++) slotsToShoot.push(i);
    }

    for (const idx of slotsToShoot) {
      if (sequenceAbortRef.current) break;
      setSelectedSlotIndex(idx);
      const ok = await runSingleCountdown(countdownDuration);
      if (!ok || sequenceAbortRef.current) break;
      await executeShutterCapture(idx);
      // Brief pause between consecutive shots so user can strike a new pose
      if (idx !== slotsToShoot[slotsToShoot.length - 1]) {
        await new Promise((r) => {
          countdownTimerRef.current = window.setTimeout(r, 750);
        });
      }
    }

    setSelectedSlotIndex(null);
    setIsSequenceRunning(false);
  };

  // Manual file upload into active target slot (graceful fallback when camera is unavailable)
  const handleUploadSlotFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = async () => {
      const rawDataUrl = String(reader.result);
      const previewDataUrl = await renderSingleFilteredPhoto(
        rawDataUrl,
        activeFilterId,
        520
      );
      soundEngine.playShutterClick();
      onCaptureSlot(targetSlot, {
        id: `upload-${Date.now()}-${targetSlot}`,
        slotIndex: targetSlot,
        rawDataUrl,
        previewDataUrl,
        motionFrames: [rawDataUrl],
        filterId: activeFilterId,
        arEffectId: 'none',
        timestamp: Date.now(),
      });
      setSelectedSlotIndex(null);
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  const filteredArEffects = useMemo(() => {
    if (arCategoryFilter === 'All') return AR_EFFECTS;
    return AR_EFFECTS.filter(
      (e) => e.category === arCategoryFilter || e.id === 'none'
    );
  }, [arCategoryFilter]);

  const cameraUnavailable = !useSimulator && (!stream || Boolean(cameraError));

  return (
    <main className="flex-1 min-h-0 min-w-0 flex flex-col lg:flex-row bg-[#181816] text-[#F5F2EB] overflow-hidden">
      {/* =================================================================
          LEFT / TOP: LIVE CAMERA VIEWFINDER & FILMSTRIP ROLL
         ================================================================= */}
      <section className="flex-1 min-w-0 flex flex-col min-h-0 relative lg:border-r lg:border-[#2A2927]">
        {/* Top Viewfinder Instrument Bar */}
        <div className="h-10 shrink-0 px-3 sm:px-4 border-b border-[#2A2927] bg-[#141412] flex items-center justify-between gap-2 font-mono text-[11px]">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="flex items-center gap-1.5 text-[#F5F2EB] font-semibold">
              <span className="w-2 h-2 bg-[#D9381E] inline-block" />
              SHOT {Math.min(targetSlot + 1, template.shotCount)} / {template.shotCount}
            </span>
            <span className="text-[#4A4741]">|</span>
            <span className="text-[#9A958B] truncate">
              {filterSpec.code}
              {activeArEffectId !== 'none' ? ` + ${arSpec.code}` : ''}
            </span>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {/* AR Tracking Status Pill */}
            <span className="hidden sm:inline-flex items-center gap-1.5 px-2 py-0.5 border border-[#2A2927] bg-[#1D1C1A] text-[10px] text-[#A8A399]">
              <span
                className={`w-1.5 h-1.5 rounded-full ${
                  useSimulator
                    ? 'bg-[#E0B24C]'
                    : trackerStatus === 'ready'
                    ? 'bg-[#4BB543]'
                    : trackerStatus === 'loading'
                    ? 'bg-[#E0B24C]'
                    : 'bg-[#D9381E]'
                }`}
              />
              {useSimulator
                ? 'SIMULATOR · 1 FACE'
                : trackerStatus === 'loading'
                ? 'LOADING AR...'
                : trackerStatus === 'ready'
                ? `AR READY · ${faceCount} FACE${faceCount === 1 ? '' : 'S'}`
                : 'OPTICAL ONLY'}
            </span>

            {/* Mirror toggle */}
            {!useSimulator && (
              <button
                type="button"
                onClick={() => {
                  soundEngine.playSwitchClick();
                  setMirrored((m) => !m);
                }}
                className={`p-1.5 border cursor-pointer ${
                  mirrored
                    ? 'border-[#4A4741] text-[#F5F2EB]'
                    : 'border-[#2A2927] text-[#7D786F]'
                }`}
                title="Toggle viewfinder mirror"
              >
                <FlipHorizontal2 className="w-3.5 h-3.5" />
              </button>
            )}

            {/* CV Telemetry & Smoothing HUD Toggle */}
            <button
              type="button"
              onClick={() => {
                soundEngine.playSwitchClick();
                setShowCvHud((v) => !v);
              }}
              className={`px-2 py-1 border text-[10px] flex items-center gap-1 cursor-pointer ${
                showCvHud
                  ? 'border-[#D9381E] bg-[#D9381E] text-[#F5F2EB]'
                  : 'border-[#2A2927] hover:border-[#5E5B54] bg-[#1D1C1A] text-[#D6D1C4]'
              }`}
              title="Toggle CV Telemetry & Smoothing HUD"
            >
              <Activity className="w-3 h-3" />
              <span className="hidden xs:inline">CV</span>
            </button>

            {/* Simulator / Camera Switch */}
            <button
              type="button"
              onClick={() => {
                soundEngine.playSwitchClick();
                if (useSimulator) {
                  onRequestRealCamera();
                } else {
                  onSwitchToSimulator();
                }
              }}
              className="px-2 py-1 border border-[#2A2927] hover:border-[#5E5B54] bg-[#1D1C1A] text-[10px] text-[#D6D1C4] flex items-center gap-1 cursor-pointer"
              title={useSimulator ? 'Switch to webcam' : 'Switch to Studio Simulator'}
            >
              {useSimulator ? (
                <>
                  <Camera className="w-3 h-3 text-[#D9381E]" />
                  <span>WEBCAM</span>
                </>
              ) : (
                <>
                  <Cpu className="w-3 h-3 text-[#E0B24C]" />
                  <span>SIM</span>
                </>
              )}
            </button>
          </div>
        </div>

        {/* Main Viewfinder Stage (full-bleed on mobile, framed workbench on desktop) */}
        <div className="flex-1 relative bg-[#0F0F0E] overflow-hidden flex items-center justify-center min-h-[260px]">
          {cameraUnavailable ? (
            /* Graceful Camera Fallback State */
            <div className="max-w-md mx-auto p-6 border border-[#2A2927] bg-[#181816] text-center flex flex-col items-center gap-4">
              <AlertTriangle className="w-8 h-8 text-[#D9381E]" />
              <div>
                <h2 className="font-bold text-base">Camera Access Unavailable</h2>
                <p className="mt-1.5 text-xs text-[#9A958B] leading-relaxed">
                  {cameraError ||
                    'No active webcam stream detected. You can switch to the interactive Studio Simulator (with full AR face tracking) or upload test photos into each slot.'}
                </p>
              </div>
              <div className="flex flex-wrap justify-center gap-2.5 w-full">
                <button
                  type="button"
                  onClick={() => {
                    soundEngine.playSwitchClick();
                    onSwitchToSimulator();
                  }}
                  className="btn-tactile px-4 py-2.5 bg-[#D9381E] text-[#F5F2EB] font-mono text-xs uppercase cursor-pointer flex items-center gap-2"
                >
                  <Cpu className="w-3.5 h-3.5" />
                  Launch Studio Simulator
                </button>
                <button
                  type="button"
                  onClick={() => uploadSlotInputRef.current?.click()}
                  className="btn-tactile px-4 py-2.5 border border-[#4A4741] bg-[#22211E] text-[#F5F2EB] font-mono text-xs uppercase cursor-pointer flex items-center gap-2"
                >
                  <ImagePlus className="w-3.5 h-3.5" />
                  Upload Photo
                </button>
                <button
                  type="button"
                  onClick={() => onRequestRealCamera()}
                  className="btn-tactile px-3 py-2.5 border border-[#2A2927] text-[#9A958B] hover:text-[#F5F2EB] font-mono text-xs uppercase cursor-pointer"
                >
                  Retry Camera
                </button>
              </div>
            </div>
          ) : (
            <div className="relative w-full h-full flex items-center justify-center overflow-hidden">
              {/* Filtered Video + AR Layer Container */}
              <div
                className="relative w-full h-full flex items-center justify-center"
                style={{ filter: filterSpec.cssFilter }}
              >
                {/* Real Camera <video> */}
                <video
                  ref={videoRef}
                  playsInline
                  muted
                  autoPlay
                  className={`w-full h-full object-cover ${
                    useSimulator ? 'hidden' : 'block'
                  }`}
                  style={{
                    transform: mirrored ? 'scaleX(-1)' : 'none',
                  }}
                />

                {/* Simulated Studio Portrait <canvas> */}
                <canvas
                  ref={simCanvasRef}
                  className={`w-full h-full object-cover ${
                    useSimulator ? 'block' : 'hidden'
                  }`}
                />

                {/* Real-Time 60 FPS AR Face Overlay <canvas> */}
                <canvas
                  ref={overlayCanvasRef}
                  className="absolute inset-0 w-full h-full object-cover pointer-events-none"
                />

                {/* Optional Film Tint Overlay for Live Preview Parity */}
                {filterSpec.previewOverlay && (
                  <div
                    className="absolute inset-0 pointer-events-none"
                    style={{
                      backgroundColor: filterSpec.previewOverlay.color,
                      mixBlendMode: filterSpec.previewOverlay.blendMode,
                      opacity: filterSpec.previewOverlay.opacity,
                    }}
                  />
                )}
              </div>

              {/* Optical Viewfinder Reticle Overlay (Never obstructs face) */}
              <div className="absolute inset-3 sm:inset-5 pointer-events-none">
                <div className="reticle-corner top-0 left-0 border-t-2 border-l-2 border-[#F5F2EB]/60" />
                <div className="reticle-corner top-0 right-0 border-t-2 border-r-2 border-[#F5F2EB]/60" />
                <div className="reticle-corner bottom-0 left-0 border-b-2 border-l-2 border-[#F5F2EB]/60" />
                <div className="reticle-corner bottom-0 right-0 border-b-2 border-r-2 border-[#F5F2EB]/60" />
              </div>

              {/* Reactive Hint / Retake Slot Indicator Badge (Top-left inside frame) */}
              <div className="absolute top-3 left-3 flex flex-wrap items-center gap-1.5 pointer-events-none">
                {selectedSlotIndex !== null && shots[selectedSlotIndex] && (
                  <span className="px-2 py-1 bg-[#D9381E] text-[#F5F2EB] font-mono text-[10px] uppercase tracking-wider">
                    RETAKING SLOT 0{selectedSlotIndex + 1}
                  </span>
                )}
                {arSpec.reactiveHint && (
                  <span className="px-2 py-1 bg-[#181816]/85 border border-[#4A4741] text-[#F5F2EB] font-mono text-[10px]">
                    TIP: {arSpec.reactiveHint}
                  </span>
                )}
              </div>

              {/* Simulator Expression Controls (only visible in Simulator mode) */}
              {useSimulator && (
                <div className="absolute bottom-3 left-3 flex items-center gap-1 bg-[#181816]/90 border border-[#2A2927] p-1 font-mono text-[10px]">
                  <span className="px-1.5 text-[#8C877D]">POSE:</span>
                  {(['auto', 'smile', 'surprised'] as const).map((expr) => (
                    <button
                      key={expr}
                      type="button"
                      onClick={() => {
                        soundEngine.playSwitchClick();
                        setSimExpression(expr);
                      }}
                      className={`px-2 py-0.5 uppercase cursor-pointer ${
                        simExpression === expr
                          ? 'bg-[#D9381E] text-[#F5F2EB]'
                          : 'text-[#A8A399] hover:text-[#F5F2EB]'
                      }`}
                    >
                      {expr}
                    </button>
                  ))}
                </div>
              )}

              {/* Non-Intrusive CV Telemetry & Temporal Smoothing HUD (Top-Right Corner) */}
              {showCvHud && (
                <div className="absolute top-3 right-3 z-20 w-64 sm:w-72 bg-[#141412]/92 border border-[#3A3835] text-[#F5F2EB] p-2.5 font-mono text-[10px] space-y-2 shadow-[0_10px_28px_rgba(0,0,0,0.6)]">
                  <div className="flex items-center justify-between border-b border-[#2A2927] pb-1.5">
                    <span className="flex items-center gap-1.5 font-semibold text-[#F5F2EB]">
                      <Activity className="w-3 h-3 text-[#D9381E]" />
                      CV TELEMETRY
                    </span>
                    <span className="text-[#8C877D]">
                      N={telemetrySummary.sampleCount} · {videoResRef.current}
                    </span>
                  </div>

                  {/* Live Performance Metrics */}
                  <div className="grid grid-cols-3 gap-1.5 text-center">
                    <div className="bg-[#1C1B19] border border-[#2A2927] p-1">
                      <div className="text-[9px] text-[#8C877D]">FPS</div>
                      <div className="font-semibold text-xs text-[#F5F2EB]">
                        {telemetrySummary.latest?.fps.toFixed(1) ?? '0.0'}
                      </div>
                      <div className="text-[8px] text-[#7D786F]">
                        avg {telemetrySummary.fps.avg.toFixed(1)}
                      </div>
                    </div>
                    <div className="bg-[#1C1B19] border border-[#2A2927] p-1">
                      <div className="text-[9px] text-[#8C877D]">INFER</div>
                      <div className="font-semibold text-xs text-[#E0B24C]">
                        {telemetrySummary.latest?.inferenceMs.toFixed(1) ?? '0.0'}ms
                      </div>
                      <div className="text-[8px] text-[#7D786F]">
                        p95 {telemetrySummary.inferenceMs.p95.toFixed(1)}ms
                      </div>
                    </div>
                    <div className="bg-[#1C1B19] border border-[#2A2927] p-1">
                      <div className="text-[9px] text-[#8C877D]">RENDER</div>
                      <div className="font-semibold text-xs text-[#70E4E8]">
                        {telemetrySummary.latest?.arRenderMs.toFixed(2) ?? '0.00'}ms
                      </div>
                      <div className="text-[8px] text-[#7D786F]">
                        p95 {telemetrySummary.arRenderMs.p95.toFixed(2)}ms
                      </div>
                    </div>
                  </div>

                  {/* Live 3D Head Pose Readout */}
                  <div className="bg-[#1C1B19] border border-[#2A2927] px-2 py-1.5 flex items-center justify-between">
                    <div className="text-[#A8A399]">
                      {livePose ? (
                        <span>
                          Y:{Math.round((livePose.yaw * 180) / Math.PI)}° P:
                          {Math.round((livePose.pitch * 180) / Math.PI)}° R:
                          {Math.round((livePose.roll * 180) / Math.PI)}°
                        </span>
                      ) : (
                        <span>NO FACE LOCK</span>
                      )}
                    </div>
                    <span
                      className={`px-1 py-0.5 text-[8px] uppercase border ${
                        livePose?.source === 'matrix'
                          ? 'border-[#4BB543]/50 text-[#4BB543]'
                          : 'border-[#E0B24C]/50 text-[#E0B24C]'
                      }`}
                    >
                      {livePose ? livePose.source : 'IDLE'}
                    </span>
                  </div>

                  {/* One-Euro Temporal Smoothing Preset */}
                  <div className="flex items-center justify-between gap-1.5">
                    <span className="text-[9px] text-[#8C877D]">SMOOTH:</span>
                    <div className="flex border border-[#2A2927] flex-1">
                      {(['off', 'balanced', 'smooth'] as SmoothingPreset[]).map(
                        (preset) => (
                          <button
                            key={preset}
                            type="button"
                            onClick={() => {
                              soundEngine.playSwitchClick();
                              setSmoothingPreset(preset);
                            }}
                            className={`flex-1 py-0.5 text-[9px] uppercase cursor-pointer ${
                              smoothingPreset === preset
                                ? 'bg-[#D9381E] text-[#F5F2EB] font-semibold'
                                : 'bg-[#1C1B19] text-[#9A958B] hover:text-[#F5F2EB]'
                            }`}
                          >
                            {preset}
                          </button>
                        )
                      )}
                    </div>
                  </div>

                  {/* Benchmark Actions: Reset / Export JSON / Export CSV */}
                  <div className="flex items-center gap-1 pt-0.5">
                    <button
                      type="button"
                      onClick={() => {
                        soundEngine.playSwitchClick();
                        cvTelemetry.reset();
                        setTelemetrySummary(cvTelemetry.getSummary());
                      }}
                      className="px-2 py-1 border border-[#2A2927] hover:border-[#F5F2EB] bg-[#1C1B19] text-[#A8A399] hover:text-[#F5F2EB] flex items-center gap-1 cursor-pointer"
                    >
                      <RotateCcw className="w-2.5 h-2.5" />
                      <span>CLR</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        soundEngine.playSwitchClick();
                        cvTelemetry.downloadTelemetry('json', {
                          sourceMode: useSimulator ? 'simulator' : 'camera',
                          arEffectId: activeArEffectId,
                          smoothingPreset,
                          videoResolution: videoResRef.current,
                        });
                      }}
                      className="flex-1 px-2 py-1 border border-[#2A2927] hover:border-[#F5F2EB] bg-[#1C1B19] text-[#D6D1C4] flex items-center justify-center gap-1 cursor-pointer"
                    >
                      <Download className="w-2.5 h-2.5" />
                      <span>JSON</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        soundEngine.playSwitchClick();
                        cvTelemetry.downloadTelemetry('csv', {
                          sourceMode: useSimulator ? 'simulator' : 'camera',
                          arEffectId: activeArEffectId,
                          smoothingPreset,
                          videoResolution: videoResRef.current,
                        });
                      }}
                      className="flex-1 px-2 py-1 border border-[#2A2927] hover:border-[#F5F2EB] bg-[#1C1B19] text-[#D6D1C4] flex items-center justify-center gap-1 cursor-pointer"
                    >
                      <Download className="w-2.5 h-2.5" />
                      <span>CSV</span>
                    </button>
                  </div>
                </div>
              )}

              {/* Countdown Monospace Numerals */}
              {countdownValue !== null && (
                <div className="absolute inset-0 flex items-center justify-center pointer-events-none bg-[#181816]/20">
                  <div className="flex flex-col items-center">
                    <span className="font-mono font-semibold text-8xl sm:text-9xl text-[#F5F2EB] drop-shadow-[0_4px_24px_rgba(0,0,0,0.85)]">
                      {countdownValue}
                    </span>
                    <span className="font-mono text-xs tracking-[0.25em] uppercase bg-[#181816]/80 px-3 py-1 border border-[#F5F2EB]/30 mt-2">
                      HOLD POSE · SLOT 0{targetSlot + 1}
                    </span>
                  </div>
                </div>
              )}

              {/* Screen Flash Overlay on Shutter Release */}
              {showFlash && (
                <div
                  key={flashKey}
                  className="absolute inset-0 bg-[#FFFDF8] pointer-events-none animate-shutter-flash z-30"
                />
              )}
            </div>
          )}
        </div>

        {/* Captured Filmstrip Slot Tray (Click any slot to Retake individually) */}
        <div className="shrink-0 bg-[#141412] border-t border-[#2A2927] px-3 py-2 flex items-center gap-2 overflow-x-auto no-scrollbar">
          <div className="flex items-center gap-2 flex-1 min-w-0">
            {Array.from({ length: template.shotCount }).map((_, idx) => {
              const shot = shots[idx] ?? null;
              const isTarget = idx === targetSlot;
              return (
                <button
                  key={idx}
                  type="button"
                  onClick={() => {
                    soundEngine.playSwitchClick();
                    setSelectedSlotIndex(idx);
                  }}
                  className={`relative shrink-0 w-16 h-12 sm:w-20 sm:h-14 border overflow-hidden group cursor-pointer transition-colors ${
                    isTarget
                      ? 'border-[#D9381E] ring-1 ring-[#D9381E]'
                      : shot
                      ? 'border-[#4A4741] hover:border-[#F5F2EB]'
                      : 'border-[#2A2927] bg-[#1C1B19]'
                  }`}
                  title={
                    shot
                      ? `Click to retake Shot #${idx + 1}`
                      : `Target Slot #${idx + 1}`
                  }
                >
                  {shot ? (
                    <>
                      <img
                        src={shot.previewDataUrl}
                        alt={`Shot ${idx + 1}`}
                        className="w-full h-full object-cover"
                      />
                      <div className="absolute inset-0 bg-[#181816]/65 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center font-mono text-[9px] text-[#F5F2EB] gap-1">
                        <RotateCcw className="w-3 h-3" />
                        RETAKE
                      </div>
                    </>
                  ) : (
                    <div className="w-full h-full flex items-center justify-center font-mono text-[11px] text-[#6B675E]">
                      0{idx + 1}
                    </div>
                  )}
                  <span
                    className={`absolute top-0.5 left-0.5 px-1 font-mono text-[9px] leading-tight ${
                      isTarget
                        ? 'bg-[#D9381E] text-[#F5F2EB]'
                        : 'bg-[#181816]/85 text-[#D6D1C4]'
                    }`}
                  >
                    {idx + 1}
                  </span>
                </button>
              );
            })}
          </div>

          {/* Slot Upload + Reset Strip Controls */}
          <div className="flex items-center gap-1.5 shrink-0 pl-2 border-l border-[#2A2927]">
            <button
              type="button"
              onClick={() => uploadSlotInputRef.current?.click()}
              className="h-9 px-2.5 border border-[#2A2927] hover:border-[#5E5B54] bg-[#1D1C1A] font-mono text-[10px] text-[#D6D1C4] flex items-center gap-1 cursor-pointer"
              title={`Upload photo into Slot #${targetSlot + 1}`}
            >
              <ImagePlus className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">UPLOAD #{targetSlot + 1}</span>
            </button>
            <input
              ref={uploadSlotInputRef}
              type="file"
              accept="image/*"
              className="hidden"
              onChange={handleUploadSlotFile}
            />
            {capturedCount > 0 && (
              <button
                type="button"
                onClick={() => {
                  soundEngine.playSwitchClick();
                  setSelectedSlotIndex(null);
                  onClearAllShots();
                }}
                className="h-9 px-2 border border-[#2A2927] hover:border-[#D9381E] text-[#9A958B] hover:text-[#D9381E] font-mono text-[10px] cursor-pointer"
                title="Clear all shots"
              >
                RESET
              </button>
            )}
          </div>
        </div>

        {/* Physical Shutter & Timer Deck */}
        <div className="shrink-0 bg-[#181816] border-t border-[#2A2927] px-3 sm:px-5 py-2.5 flex items-center justify-between gap-2">
          {/* Left: Countdown Dial (3s / 5s / 10s) */}
          <div className="flex items-center gap-1.5">
            <Timer className="w-3.5 h-3.5 text-[#8C877D] hidden sm:block" />
            <div className="flex border border-[#2A2927] bg-[#121210] font-mono text-[11px]">
              {([3, 5, 10] as CountdownDuration[]).map((sec) => (
                <button
                  key={sec}
                  type="button"
                  onClick={() => {
                    soundEngine.playSwitchClick();
                    setCountdownDuration(sec);
                  }}
                  className={`px-2 py-1.5 cursor-pointer transition-colors ${
                    countdownDuration === sec
                      ? 'bg-[#F5F2EB] text-[#181816] font-semibold'
                      : 'text-[#8C877D] hover:text-[#F5F2EB]'
                  }`}
                >
                  {sec}s
                </button>
              ))}
            </div>

            {!perShotMode && (
              <button
                type="button"
                onClick={() => {
                  soundEngine.playSwitchClick();
                  setIsAutoSequence((v) => !v);
                }}
                className={`hidden md:inline-flex px-2 py-1.5 border font-mono text-[10px] uppercase cursor-pointer ${
                  isAutoSequence
                    ? 'border-[#4A4741] bg-[#22211E] text-[#F5F2EB]'
                    : 'border-[#2A2927] text-[#7D786F]'
                }`}
                title="Automatically capture remaining slots in sequence"
              >
                AUTO {isAutoSequence ? 'ON' : 'OFF'}
              </button>
            )}
          </div>

          {/* Center: Physical Tactile Crimson Shutter Release */}
          <button
            type="button"
            disabled={cameraUnavailable}
            onClick={handleShutterPress}
            className="btn-tactile flex items-center gap-2.5 h-12 px-5 sm:px-7 bg-[#D9381E] hover:bg-[#C22F17] disabled:opacity-40 text-[#F5F2EB] border border-[#F5F2EB]/25 font-mono text-xs font-semibold uppercase tracking-wider cursor-pointer"
          >
            <span className="w-3.5 h-3.5 rounded-full border-2 border-[#F5F2EB] flex items-center justify-center">
              <span className="w-1.5 h-1.5 rounded-full bg-[#F5F2EB]" />
            </span>
            <span>
              {isSequenceRunning
                ? 'STOP'
                : selectedSlotIndex !== null && shots[selectedSlotIndex]
                ? `RETAKE #${selectedSlotIndex + 1}`
                : perShotMode || !isAutoSequence
                ? `SHOOT #${targetSlot + 1}`
                : allCaptured
                ? 'RESHOOT ALL'
                : 'SHUTTER'}
            </span>
          </button>

          {/* Right: Proceed to Darkroom Workbench */}
          <button
            type="button"
            disabled={capturedCount === 0 || isSequenceRunning}
            onClick={() => {
              soundEngine.playSwitchClick();
              onProceedToWorkbench();
            }}
            className={`btn-tactile h-10 px-3 sm:px-4 border font-mono text-[11px] uppercase flex items-center gap-1.5 cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed ${
              allCaptured
                ? 'bg-[#F5F2EB] text-[#181816] border-[#F5F2EB] font-semibold'
                : 'bg-[#22211E] text-[#D6D1C4] border-[#3A3835] hover:border-[#F5F2EB]'
            }`}
          >
            <span className="hidden sm:inline">DARKROOM</span>
            <span className="sm:hidden">EDIT</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </section>

      {/* =================================================================
          RIGHT (DESKTOP) / BOTTOM DOCK (MOBILE): 3-TAB STUDIO CONSOLE
         ================================================================= */}
      <aside className="shrink-0 w-full lg:w-[390px] xl:w-[420px] bg-[#181816] border-t lg:border-t-0 border-[#2A2927] flex flex-col max-h-[38vh] lg:max-h-none">
        {/* Per-Shot Effect Mode Physical Switch */}
        <div className="px-3.5 py-2 border-b border-[#2A2927] bg-[#141412] flex items-center justify-between gap-2">
          <div className="min-w-0">
            <div className="font-mono text-[10px] uppercase tracking-wider text-[#F5F2EB] flex items-center gap-1.5">
              <Wand2 className="w-3 h-3 text-[#D9381E]" />
              Per-Shot Effect Mode
            </div>
            <p className="hidden lg:block text-[11px] text-[#8C877D] truncate">
              Switch AR props or film stocks between individual shots
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              soundEngine.playSwitchClick();
              onTogglePerShotMode();
            }}
            className={`shrink-0 px-2.5 py-1 border font-mono text-[10px] uppercase cursor-pointer transition-colors ${
              perShotMode
                ? 'bg-[#D9381E] border-[#D9381E] text-[#F5F2EB] font-semibold'
                : 'bg-[#22211E] border-[#3A3835] text-[#9A958B] hover:text-[#F5F2EB]'
            }`}
          >
            {perShotMode ? 'ACTIVE' : 'OFF'}
          </button>
        </div>

        {/* 3-Tab Console Header */}
        <div className="grid grid-cols-3 border-b border-[#2A2927] font-mono text-[11px]">
          {(
            [
              { id: 'layout', label: 'LAYOUT', count: '6', icon: Grid },
              { id: 'ar', label: 'AR PROPS', count: '15', icon: Sparkles },
              { id: 'filters', label: 'FILTERS', count: '15', icon: Sliders },
            ] as const
          ).map((tab) => {
            const Icon = tab.icon;
            const active = consoleTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => {
                  soundEngine.playSwitchClick();
                  setConsoleTab(tab.id);
                }}
                className={`py-2.5 px-2 flex items-center justify-center gap-1.5 border-b-2 transition-colors cursor-pointer ${
                  active
                    ? 'border-[#D9381E] bg-[#22211E] text-[#F5F2EB]'
                    : 'border-transparent text-[#8C877D] hover:text-[#D6D1C4]'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{tab.label}</span>
                <span className="text-[9px] opacity-60">{tab.count}</span>
              </button>
            );
          })}
        </div>

        {/* Tab Panel Content (Horizontal swipe carousel on mobile, structured drawer grid on desktop) */}
        <div className="flex-1 overflow-y-auto p-3">
          {/* TAB 1: 6 STRIP LAYOUTS */}
          {consoleTab === 'layout' && (
            <div className="flex lg:grid lg:grid-cols-2 gap-2.5 overflow-x-auto lg:overflow-x-visible no-scrollbar pb-1">
              {STRIP_TEMPLATES.map((tpl) => {
                const active = tpl.id === templateId;
                return (
                  <button
                    key={tpl.id}
                    type="button"
                    onClick={() => {
                      soundEngine.playSwitchClick();
                      onChangeTemplate(tpl.id);
                      setSelectedSlotIndex(null);
                    }}
                    className={`btn-tactile shrink-0 w-40 lg:w-auto p-3 border text-left transition-colors cursor-pointer ${
                      active
                        ? 'border-[#D9381E] bg-[#262320] text-[#F5F2EB]'
                        : 'border-[#2A2927] bg-[#1E1D1B] text-[#C8C2B4] hover:border-[#4A4741]'
                    }`}
                  >
                    {/* Architectural wireframe preview */}
                    <div className="flex items-start justify-between gap-2 mb-2.5">
                      <div
                        className="border border-[#4A4741] bg-[#141412] p-1 grid gap-0.5"
                        style={{
                          gridTemplateColumns: `repeat(${tpl.cols}, minmax(0, 1fr))`,
                          width: tpl.cols === 2 ? '36px' : '24px',
                        }}
                      >
                        {Array.from({ length: tpl.shotCount }).map((_, idx) => (
                          <div
                            key={idx}
                            className={`h-2.5 ${
                              active ? 'bg-[#D9381E]' : 'bg-[#5E5B54]'
                            }`}
                          />
                        ))}
                      </div>
                      <span className="font-mono text-[10px] text-[#8C877D]">
                        {tpl.shotCount} SHOTS
                      </span>
                    </div>
                    <div className="font-semibold text-xs leading-snug">
                      {tpl.name}
                    </div>
                    <div className="font-mono text-[9px] text-[#8C877D] mt-0.5">
                      {tpl.filmCode}
                    </div>
                  </button>
                );
              })}
            </div>
          )}

          {/* TAB 2: 15 REAL-TIME AR FACE EFFECTS */}
          {consoleTab === 'ar' && (
            <div className="flex flex-col gap-2.5">
              {/* Category Filter Strip */}
              <div className="flex items-center gap-1 overflow-x-auto no-scrollbar font-mono text-[10px]">
                {(['All', 'Head', 'Eyes', 'Face & Mesh'] as const).map((cat) => (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => {
                      soundEngine.playSwitchClick();
                      setArCategoryFilter(cat);
                    }}
                    className={`shrink-0 px-2.5 py-1 border cursor-pointer ${
                      arCategoryFilter === cat
                        ? 'border-[#F5F2EB] bg-[#F5F2EB] text-[#181816] font-semibold'
                        : 'border-[#2A2927] bg-[#1E1D1B] text-[#9A958B] hover:text-[#F5F2EB]'
                    }`}
                  >
                    {cat.toUpperCase()}
                  </button>
                ))}
              </div>

              {/* Effects List (Horizontal scroll on mobile, 2-col grid on desktop) */}
              <div className="flex lg:grid lg:grid-cols-2 gap-2 overflow-x-auto lg:overflow-x-visible no-scrollbar pb-1">
                {filteredArEffects.map((effect) => {
                  const active = effect.id === activeArEffectId;
                  return (
                    <button
                      key={effect.id}
                      type="button"
                      onClick={() => {
                        soundEngine.playSwitchClick();
                        onChangeArEffect(effect.id);
                      }}
                      className={`btn-tactile shrink-0 w-36 lg:w-auto p-2.5 border text-left transition-colors cursor-pointer flex flex-col justify-between ${
                        active
                          ? 'border-[#D9381E] bg-[#262320] text-[#F5F2EB]'
                          : 'border-[#2A2927] bg-[#1E1D1B] text-[#C8C2B4] hover:border-[#4A4741]'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-1.5">
                        <span
                          className="w-2.5 h-2.5 inline-block border border-[#F5F2EB]/20"
                          style={{ backgroundColor: effect.badgeColor }}
                        />
                        <span className="font-mono text-[9px] text-[#8C877D]">
                          {effect.code}
                        </span>
                      </div>
                      <div className="mt-2">
                        <div className="font-semibold text-xs leading-tight flex items-center justify-between gap-1">
                          <span className="truncate">{effect.shortName}</span>
                          {active && <Check className="w-3 h-3 text-[#D9381E] shrink-0" />}
                        </div>
                        <div className="hidden lg:block text-[10px] text-[#8C877D] mt-1 line-clamp-2 leading-snug">
                          {effect.description}
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* TAB 3: 15 FILM FILTERS */}
          {consoleTab === 'filters' && (
            <div className="flex lg:grid lg:grid-cols-2 gap-2 overflow-x-auto lg:overflow-x-visible no-scrollbar pb-1">
              {FILM_FILTERS.map((flt) => {
                const active = flt.id === activeFilterId;
                return (
                  <button
                    key={flt.id}
                    type="button"
                    onClick={() => {
                      soundEngine.playSwitchClick();
                      onChangeFilter(flt.id);
                    }}
                    className={`btn-tactile shrink-0 w-36 lg:w-auto p-2.5 border text-left transition-colors cursor-pointer ${
                      active
                        ? 'border-[#D9381E] bg-[#262320] text-[#F5F2EB]'
                        : 'border-[#2A2927] bg-[#1E1D1B] text-[#C8C2B4] hover:border-[#4A4741]'
                    }`}
                  >
                    {/* 3-Band Film Emulsion Color Swatch */}
                    <div className="flex items-center justify-between gap-2 mb-2">
                      <div className="flex h-3 w-12 border border-[#3A3835] overflow-hidden">
                        {flt.swatchColors.map((hex, i) => (
                          <span
                            key={i}
                            className="flex-1 h-full"
                            style={{ backgroundColor: hex }}
                          />
                        ))}
                      </div>
                      <span className="font-mono text-[9px] text-[#8C877D]">
                        {flt.code}
                      </span>
                    </div>

                    <div className="font-semibold text-xs leading-tight flex items-center justify-between gap-1">
                      <span className="truncate">{flt.name}</span>
                      {active && <Check className="w-3 h-3 text-[#D9381E] shrink-0" />}
                    </div>
                    <div className="font-mono text-[9px] text-[#7D786F] mt-0.5 uppercase">
                      {flt.category}
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </aside>
    </main>
  );
}
