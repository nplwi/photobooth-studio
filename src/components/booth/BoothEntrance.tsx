import React, { useMemo, useRef, useState } from 'react';
import { ArrowRight, Camera, Cpu, Layers, Sparkles, Upload } from 'lucide-react';
import { QUICK_PRESETS } from '../../data/strips';
import type { QuickPreset } from '../../types';
import { soundEngine } from '../../utils/soundEffects';
import { generateSampleStripDataUrl } from '../../utils/stripRenderer';

interface BoothEntranceProps {
  onEnterBooth: (options?: { preset?: QuickPreset; useSimulator?: boolean }) => void;
  onQuickUploadPhotos: (files: FileList) => void;
  cameraRequestError: string | null;
  isRequestingCamera: boolean;
}

interface DraggableStripState {
  id: string;
  label: string;
  code: string;
  src: string;
  x: number;
  y: number;
  rotate: number;
  zIndex: number;
  widthClass: string;
}

export function BoothEntrance({
  onEnterBooth,
  onQuickUploadPhotos,
  cameraRequestError,
  isRequestingCamera,
}: BoothEntranceProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const deskRef = useRef<HTMLDivElement | null>(null);

  const sampleAssets = useMemo(
    () => ({
      classic: generateSampleStripDataUrl('classic'),
      noir: generateSampleStripDataUrl('noir'),
      polaroid: generateSampleStripDataUrl('polaroid'),
    }),
    []
  );

  const [strips, setStrips] = useState<DraggableStripState[]>(() => [
    {
      id: 'classic',
      label: 'CLASSIC 1×4',
      code: 'DISP-98',
      src: sampleAssets.classic,
      x: 24,
      y: 18,
      rotate: -5.5,
      zIndex: 2,
      widthClass: 'w-36 sm:w-44',
    },
    {
      id: 'noir',
      label: '35MM NOIR',
      code: 'NOIR-400',
      src: sampleAssets.noir,
      x: 158,
      y: 52,
      rotate: 4.2,
      zIndex: 3,
      widthClass: 'w-36 sm:w-44',
    },
    {
      id: 'polaroid',
      label: 'SX-70 INSTANT',
      code: 'POL-600',
      src: sampleAssets.polaroid,
      x: 68,
      y: 235,
      rotate: -2.4,
      zIndex: 4,
      widthClass: 'w-44 sm:w-52',
    },
  ]);

  const [hoveredId, setHoveredId] = useState<string | null>(null);
  const [tiltMap, setTiltMap] = useState<Record<string, { rx: number; ry: number }>>({});
  const dragRef = useRef<{
    id: string;
    startX: number;
    startY: number;
    origX: number;
    origY: number;
  } | null>(null);
  const topZRef = useRef(10);

  const handlePointerDown = (
    e: React.PointerEvent<HTMLDivElement>,
    strip: DraggableStripState
  ) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    topZRef.current += 1;
    const nextZ = topZRef.current;
    setStrips((prev) =>
      prev.map((s) => (s.id === strip.id ? { ...s, zIndex: nextZ } : s))
    );
    dragRef.current = {
      id: strip.id,
      startX: e.clientX,
      startY: e.clientY,
      origX: strip.x,
      origY: strip.y,
    };
  };

  const handlePointerMove = (
    e: React.PointerEvent<HTMLDivElement>,
    stripId: string
  ) => {
    if (dragRef.current && dragRef.current.id === stripId) {
      const dx = e.clientX - dragRef.current.startX;
      const dy = e.clientY - dragRef.current.startY;
      setStrips((prev) =>
        prev.map((s) =>
          s.id === stripId
            ? {
                ...s,
                x: Math.max(-24, Math.min(340, dragRef.current!.origX + dx)),
                y: Math.max(-16, Math.min(340, dragRef.current!.origY + dy)),
              }
            : s
        )
      );
      return;
    }

    // Subtle physical tilt on pointer hover
    const rect = e.currentTarget.getBoundingClientRect();
    const nx = (e.clientX - rect.left) / rect.width - 0.5;
    const ny = (e.clientY - rect.top) / rect.height - 0.5;
    setTiltMap((prev) => ({
      ...prev,
      [stripId]: { rx: -ny * 12, ry: nx * 12 },
    }));
  };

  const handlePointerUp = () => {
    dragRef.current = null;
  };

  const handlePresetClick = (preset: QuickPreset) => {
    soundEngine.playSwitchClick();
    onEnterBooth({ preset });
  };

  return (
    <main className="flex-1 overflow-y-auto bg-[#F5F2EB] text-[#181816]">
      <div className="max-w-7xl mx-auto px-4 sm:px-8 py-6 sm:py-10 lg:py-12 grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 items-start">
        {/* LEFT COLUMN: Editorial Masthead, Primary Shutter CTA & Quick-Start Presets */}
        <section className="lg:col-span-7 flex flex-col gap-6">
          {/* Spec Strip Tag */}
          <div className="flex flex-wrap items-center gap-2 font-mono text-[11px] uppercase tracking-wider text-[#6B675E]">
            <span className="px-2 py-0.5 border border-[#D6D1C4] bg-[#FAF8F4] text-[#181816]">
              ANALOG BOOTH · MODEL PS-04
            </span>
            <span>6 STRIP FORMATS</span>
            <span>·</span>
            <span>15 FILM STOCKS</span>
            <span>·</span>
            <span>15 AR FACE PROPS</span>
          </div>

          {/* Display Title */}
          <div className="border-t border-b border-[#D6D1C4] py-5 sm:py-7">
            <h1 className="text-4xl sm:text-5xl lg:text-[58px] font-extrabold tracking-[-0.03em] leading-[0.98] text-[#181816]">
              Photobooth Studio
            </h1>
            <p className="mt-4 text-sm sm:text-base text-[#4D4942] max-w-xl leading-relaxed">
              A tactile analog photo booth and darkroom workbench right in your browser.
              Track real-time 60 FPS AR props, shoot on 15 archival film stocks, sign your
              print margin, and dispense high-res strips or animated live GIFs — 100% on-device.
            </p>
          </div>

          {/* Primary Physical Action Row */}
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
            <button
              type="button"
              disabled={isRequestingCamera}
              onClick={() => {
                soundEngine.playSwitchClick();
                onEnterBooth();
              }}
              className="btn-tactile h-14 px-7 bg-[#D9381E] hover:bg-[#C22F17] text-[#F5F2EB] border border-[#181816] font-bold tracking-tight text-base flex items-center justify-center gap-3 cursor-pointer disabled:opacity-60"
            >
              <Camera className="w-5 h-5" />
              <span>{isRequestingCamera ? 'Opening Shutter...' : 'Enter Photo Booth'}</span>
              <ArrowRight className="w-4 h-4 ml-1" />
            </button>

            <button
              type="button"
              onClick={() => {
                soundEngine.playSwitchClick();
                onEnterBooth({ useSimulator: true });
              }}
              className="btn-tactile h-14 px-5 bg-[#FAF8F4] hover:bg-[#ECE7DC] text-[#181816] border border-[#181816] font-mono text-xs uppercase tracking-wider flex items-center justify-center gap-2 cursor-pointer"
            >
              <Cpu className="w-4 h-4 text-[#D9381E]" />
              <span>Studio Simulator</span>
            </button>

            <button
              type="button"
              onClick={() => {
                soundEngine.playSwitchClick();
                fileInputRef.current?.click();
              }}
              className="btn-tactile h-14 px-4 bg-transparent hover:bg-[#ECE7DC] text-[#4D4942] hover:text-[#181816] border border-[#D6D1C4] font-mono text-xs uppercase tracking-wider flex items-center justify-center gap-2 cursor-pointer"
              title="Upload your own photos directly into a strip"
            >
              <Upload className="w-4 h-4" />
              <span>Upload</span>
            </button>
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              multiple
              className="hidden"
              onChange={(e) => {
                if (e.target.files && e.target.files.length > 0) {
                  onQuickUploadPhotos(e.target.files);
                  e.target.value = '';
                }
              }}
            />
          </div>

          {cameraRequestError && (
            <div className="border border-[#D9381E] bg-[#FDF1EE] px-4 py-3 text-xs text-[#8A1F0E] flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <span className="font-mono font-semibold uppercase mr-2">CAMERA NOTICE:</span>
                <span>{cameraRequestError}</span>
              </div>
              <button
                type="button"
                onClick={() => onEnterBooth({ useSimulator: true })}
                className="shrink-0 font-mono text-[11px] uppercase px-2.5 py-1 bg-[#181816] text-[#F5F2EB] cursor-pointer"
              >
                Use Simulator Instead
              </button>
            </div>
          )}

          {/* Quick-Start Presets */}
          <div className="pt-2">
            <div className="flex items-center justify-between mb-3">
              <span className="font-mono text-[11px] uppercase tracking-widest text-[#6B675E] flex items-center gap-1.5">
                <Sparkles className="w-3.5 h-3.5 text-[#D9381E]" />
                Quick-Start Film Presets
              </span>
              <span className="font-mono text-[10px] text-[#8C877D]">
                CLICK TO LOAD &amp; SHOOT
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {QUICK_PRESETS.map((preset) => (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => handlePresetClick(preset)}
                  className="btn-tactile group text-left p-3.5 bg-[#FAF8F4] hover:bg-[#181816] hover:text-[#F5F2EB] border border-[#D6D1C4] hover:border-[#181816] transition-colors cursor-pointer"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-sm">{preset.label}</span>
                    <span className="font-mono text-[10px] px-1.5 py-0.5 border border-[#D6D1C4] group-hover:border-[#3A3835] text-[#6B675E] group-hover:text-[#D9381E]">
                      {preset.filmCode}
                    </span>
                  </div>
                  <p className="mt-1.5 text-xs text-[#6B675E] group-hover:text-[#A8A399]">
                    {preset.description}
                  </p>
                </button>
              ))}
            </div>
          </div>

          {/* Studio Capability Specs Strip */}
          <div className="grid grid-cols-3 border border-[#D6D1C4] bg-[#FAF8F4] divide-x divide-[#D6D1C4] font-mono text-[11px]">
            <div className="p-3">
              <div className="text-[#6B675E] text-[10px]">OPTICAL AR</div>
              <div className="font-semibold mt-0.5 text-[#181816]">Multi-Face 60fps</div>
            </div>
            <div className="p-3">
              <div className="text-[#6B675E] text-[10px]">LIVE STRIP</div>
              <div className="font-semibold mt-0.5 text-[#181816]">1.5s GIF &amp; WebM</div>
            </div>
            <div className="p-3">
              <div className="text-[#6B675E] text-[10px]">PRIVACY</div>
              <div className="font-semibold mt-0.5 text-[#181816]">100% Client-Side</div>
            </div>
          </div>
        </section>

        {/* RIGHT COLUMN: Interactive Draggable & Tiltable Sample Photo Strips Workbench */}
        <section className="lg:col-span-5">
          <div className="border border-[#2A2927] bg-[#181816] text-[#F5F2EB]">
            {/* Light Table Top Bar */}
            <div className="px-3.5 py-2.5 border-b border-[#2A2927] flex items-center justify-between font-mono text-[11px]">
              <span className="flex items-center gap-2 text-[#D6D1C4]">
                <Layers className="w-3.5 h-3.5 text-[#D9381E]" />
                SAMPLE PROOF TABLE
              </span>
              <span className="text-[#8C877D]">DRAG &amp; TILT STRIPS</span>
            </div>

            {/* Interactive Desk Surface */}
            <div
              ref={deskRef}
              className="relative h-[460px] sm:h-[540px] overflow-hidden select-none"
              style={{
                backgroundImage:
                  'radial-gradient(rgba(245,242,235,0.08) 1px, transparent 1px)',
                backgroundSize: '20px 20px',
              }}
            >
              {/* Hairline measurement ruler ticks along left edge */}
              <div className="absolute left-0 top-0 bottom-0 w-5 border-r border-[#2A2927] flex flex-col justify-between py-4 items-center font-mono text-[9px] text-[#5E5B54] pointer-events-none">
                <span>00</span>
                <span>10</span>
                <span>20</span>
                <span>30</span>
                <span>40</span>
              </div>

              {strips.map((strip) => {
                const tilt = tiltMap[strip.id] ?? { rx: 0, ry: 0 };
                const isHover = hoveredId === strip.id;
                return (
                  <div
                    key={strip.id}
                    onPointerDown={(e) => handlePointerDown(e, strip)}
                    onPointerMove={(e) => handlePointerMove(e, strip.id)}
                    onPointerUp={handlePointerUp}
                    onPointerEnter={() => setHoveredId(strip.id)}
                    onPointerLeave={() => {
                      setHoveredId(null);
                      setTiltMap((prev) => ({ ...prev, [strip.id]: { rx: 0, ry: 0 } }));
                    }}
                    style={{
                      left: `${strip.x}px`,
                      top: `${strip.y}px`,
                      zIndex: strip.zIndex,
                      transform: `perspective(900px) rotate(${strip.rotate}deg) rotateX(${tilt.rx}deg) rotateY(${tilt.ry}deg) scale(${
                        isHover ? 1.03 : 1
                      })`,
                      transition: dragRef.current?.id === strip.id
                        ? 'none'
                        : 'transform 180ms ease-out',
                      touchAction: 'none',
                    }}
                    className={`absolute ${strip.widthClass} cursor-grab active:cursor-grabbing group`}
                  >
                    <div className="border border-[#2A2927] bg-[#FAF8F4] shadow-[0_14px_30px_rgba(0,0,0,0.55)]">
                      <img
                        src={strip.src}
                        alt={strip.label}
                        draggable={false}
                        className="w-full h-auto block pointer-events-none"
                      />
                    </div>
                    <div className="mt-1.5 flex items-center justify-between font-mono text-[9px] text-[#A8A399] bg-[#181816]/90 px-1.5 py-0.5 border border-[#2A2927]">
                      <span>{strip.label}</span>
                      <span className="text-[#D9381E]">{strip.code}</span>
                    </div>
                  </div>
                );
              })}

              {/* Bottom table stamp */}
              <div className="absolute bottom-3 right-3 font-mono text-[10px] text-[#7D786F] border border-[#2A2927] bg-[#181816]/90 px-2 py-1 pointer-events-none">
                ARCHIVE PROOF · 300 DPI
              </div>
            </div>
          </div>
        </section>
      </div>
    </main>
  );
}
