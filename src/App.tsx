import { useCallback, useEffect, useRef, useState } from 'react';
import { StudioHeader } from './components/StudioHeader';
import { BoothEntrance } from './components/booth/BoothEntrance';
import { LiveViewfinder } from './components/booth/LiveViewfinder';
import { PrintCounter } from './components/export/PrintCounter';
import { DarkroomWorkbench } from './components/workbench/DarkroomWorkbench';
import type {
  AppStage,
  ArEffectId,
  CapturedShot,
  FilterId,
  QuickPreset,
  StripConfig,
  StripTemplateId,
} from './types';
import { soundEngine } from './utils/soundEffects';
import {
  formatArchivalDate,
  getTemplateShotCount,
  renderSingleFilteredPhoto,
} from './utils/stripRenderer';

function createEmptySlots(templateId: StripTemplateId): Array<CapturedShot | null> {
  return Array.from({ length: getTemplateShotCount(templateId) }, () => null);
}

export function App() {
  const [stage, setStage] = useState<AppStage>('entrance');
  const [muted, setMuted] = useState(false);

  // Camera & Simulator State
  const [stream, setStream] = useState<MediaStream | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [isRequestingCamera, setIsRequestingCamera] = useState(false);
  const [useSimulator, setUseSimulator] = useState(false);

  // Studio Capture Settings
  const [activeFilterId, setActiveFilterId] = useState<FilterId>('disposable-1998');
  const [activeArEffectId, setActiveArEffectId] = useState<ArEffectId>('none');
  const [perShotMode, setPerShotMode] = useState(false);

  // Strip Config & Captured Shots
  const [stripConfig, setStripConfig] = useState<StripConfig>(() => ({
    templateId: 'classic-1x4',
    frameStyle: 'white-matte',
    globalFilterId: 'per-shot',
    caption: '',
    footerImprint: 'PHOTOBOOTH STUDIO',
    showDateStamp: true,
    dateText: formatArchivalDate(),
    doodleStrokes: [],
  }));

  const [shots, setShots] = useState<Array<CapturedShot | null>>(() =>
    createEmptySlots('classic-1x4')
  );

  // Cleanup camera stream on unmount
  useEffect(() => {
    return () => {
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((t) => t.stop());
      }
    };
  }, []);

  const stopCamera = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    setStream(null);
  }, []);

  const requestCameraStream = useCallback(async (): Promise<boolean> => {
    setCameraError(null);
    setIsRequestingCamera(true);
    try {
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        throw new Error(
          'Browser camera API unavailable in this context. Use Studio Simulator or upload test photos.'
        );
      }
      stopCamera();
      const media = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: 'user',
          width: { ideal: 960, max: 1280 },
          height: { ideal: 720, max: 720 },
          frameRate: { ideal: 30, max: 30 },
        },
        audio: false,
      });
      streamRef.current = media;
      setStream(media);
      setUseSimulator(false);
      return true;
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.name === 'NotAllowedError'
            ? 'Camera permission was denied. You can continue using Studio Simulator or upload photos.'
            : err.name === 'NotFoundError'
            ? 'No webcam detected on this device. Switch to Studio Simulator or upload photos.'
            : err.message
          : 'Could not access camera.';
      setCameraError(msg);
      return false;
    } finally {
      setIsRequestingCamera(false);
    }
  }, [stopCamera]);

  const handleToggleMute = () => {
    const next = !muted;
    setMuted(next);
    soundEngine.setMuted(next);
    if (!next) {
      soundEngine.playSwitchClick();
    }
  };

  const handleChangeTemplate = (nextId: StripTemplateId) => {
    const nextCount = getTemplateShotCount(nextId);
    setStripConfig((prev) => ({ ...prev, templateId: nextId }));
    setShots((prev) => {
      const next = Array.from({ length: nextCount }, (_, i) => prev[i] ?? null);
      return next;
    });
  };

  const handleEnterBooth = async (options?: {
    preset?: QuickPreset;
    useSimulator?: boolean;
  }) => {
    if (options?.preset) {
      const p = options.preset;
      setActiveFilterId(p.filterId);
      setActiveArEffectId(p.arEffectId);
      setStripConfig((prev) => ({
        ...prev,
        templateId: p.templateId,
        frameStyle: p.frameStyle,
        globalFilterId: 'per-shot',
      }));
      setShots(createEmptySlots(p.templateId));
    }

    if (options?.useSimulator) {
      stopCamera();
      setCameraError(null);
      setUseSimulator(true);
      setStage('booth');
      return;
    }

    const ok = await requestCameraStream();
    if (ok) {
      setStage('booth');
    } else {
      // Still let user enter booth where graceful fallback (Simulator + Upload) is immediately available
      setStage('booth');
    }
  };

  const handleQuickUploadPhotos = async (files: FileList) => {
    const count = getTemplateShotCount(stripConfig.templateId);
    const chosen = Array.from(files).slice(0, count);
    if (chosen.length === 0) return;

    const loaded: Array<CapturedShot | null> = createEmptySlots(stripConfig.templateId);
    await Promise.all(
      chosen.map(
        (file, idx) =>
          new Promise<void>((resolve) => {
            const reader = new FileReader();
            reader.onload = async () => {
              const rawDataUrl = String(reader.result);
              const previewDataUrl = await renderSingleFilteredPhoto(
                rawDataUrl,
                activeFilterId,
                520
              );
              loaded[idx] = {
                id: `upload-${Date.now()}-${idx}`,
                slotIndex: idx,
                rawDataUrl,
                previewDataUrl,
                motionFrames: [rawDataUrl],
                filterId: activeFilterId,
                arEffectId: 'none',
                timestamp: Date.now(),
              };
              resolve();
            };
            reader.onerror = () => resolve();
            reader.readAsDataURL(file);
          })
      )
    );

    setShots(loaded);
    setStage('workbench');
  };

  const handleCaptureSlot = useCallback((slotIndex: number, shot: CapturedShot) => {
    setShots((prev) => {
      const next = [...prev];
      next[slotIndex] = shot;
      return next;
    });
  }, []);

  const handleSwapShots = (indexA: number, indexB: number) => {
    setShots((prev) => {
      const next = [...prev];
      const temp = next[indexA];
      next[indexA] = next[indexB];
      next[indexB] = temp;
      return next;
    });
  };

  const handleStartNewSession = () => {
    setShots(createEmptySlots(stripConfig.templateId));
    setStripConfig((prev) => ({
      ...prev,
      caption: '',
      doodleStrokes: [],
      dateText: formatArchivalDate(),
    }));
    setStage('booth');
  };

  const hasAnyShot = shots.some(Boolean);

  return (
    <div className="paper-grain h-dvh min-h-0 flex flex-col bg-[#F5F2EB] text-[#181816]">
      <StudioHeader
        stage={stage}
        muted={muted}
        onToggleMute={handleToggleMute}
        onNavigate={(nextStage) => setStage(nextStage)}
        canAccessWorkbench={hasAnyShot}
        canAccessExport={hasAnyShot}
      />

      {stage === 'entrance' && (
        <BoothEntrance
          onEnterBooth={handleEnterBooth}
          onQuickUploadPhotos={handleQuickUploadPhotos}
          cameraRequestError={cameraError}
          isRequestingCamera={isRequestingCamera}
        />
      )}

      {stage === 'booth' && (
        <LiveViewfinder
          stream={stream}
          cameraError={cameraError}
          useSimulator={useSimulator}
          onRequestRealCamera={async () => {
            await requestCameraStream();
          }}
          onSwitchToSimulator={() => {
            stopCamera();
            setCameraError(null);
            setUseSimulator(true);
          }}
          templateId={stripConfig.templateId}
          onChangeTemplate={handleChangeTemplate}
          activeFilterId={activeFilterId}
          onChangeFilter={setActiveFilterId}
          activeArEffectId={activeArEffectId}
          onChangeArEffect={setActiveArEffectId}
          perShotMode={perShotMode}
          onTogglePerShotMode={() => setPerShotMode((v) => !v)}
          shots={shots}
          onCaptureSlot={handleCaptureSlot}
          onClearAllShots={() => setShots(createEmptySlots(stripConfig.templateId))}
          onProceedToWorkbench={() => setStage('workbench')}
        />
      )}

      {stage === 'workbench' && (
        <DarkroomWorkbench
          shots={shots}
          config={stripConfig}
          onUpdateConfig={(patch) =>
            setStripConfig((prev) => ({ ...prev, ...patch }))
          }
          onSwapShots={handleSwapShots}
          onBackToBooth={() => setStage('booth')}
          onProceedToPrint={() => setStage('export')}
        />
      )}

      {stage === 'export' && (
        <PrintCounter
          shots={shots}
          config={stripConfig}
          onBackToWorkbench={() => setStage('workbench')}
          onStartNewSession={handleStartNewSession}
        />
      )}
    </div>
  );
}

export default App;
