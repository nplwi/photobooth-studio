import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowLeftRight,
  ArrowRight,
  Calendar,
  Check,
  GripVertical,
  LayoutGrid,
  Palette,
  Printer,
  Rows3,
  Sliders,
  Type,
} from 'lucide-react';
import { FILM_FILTERS } from '../../data/filters';
import { FRAME_STYLES, FRAME_STYLE_MAP, STRIP_TEMPLATE_MAP } from '../../data/strips';
import type { CapturedShot, StripConfig } from '../../types';
import { soundEngine } from '../../utils/soundEffects';
import { renderPhotoStripCanvas } from '../../utils/stripRenderer';
import { DoodlePad } from './DoodlePad';
import { HorizontalScrollStrip } from './HorizontalScrollStrip';

interface DarkroomWorkbenchProps {
  shots: Array<CapturedShot | null>;
  config: StripConfig;
  onUpdateConfig: (patch: Partial<StripConfig>) => void;
  onSwapShots: (indexA: number, indexB: number) => void;
  onBackToBooth: () => void;
  onProceedToPrint: () => void;
}

export function DarkroomWorkbench({
  shots,
  config,
  onUpdateConfig,
  onSwapShots,
  onBackToBooth,
  onProceedToPrint,
}: DarkroomWorkbenchProps) {
  const template = STRIP_TEMPLATE_MAP[config.templateId];
  const frameSpec = FRAME_STYLE_MAP[config.frameStyle];

  const previewCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const [isRendering, setIsRendering] = useState(false);
  const [substrateViewMode, setSubstrateViewMode] = useState<'strip' | 'grid'>('strip');
  const [filterViewMode, setFilterViewMode] = useState<'strip' | 'grid'>('strip');

  // Drag-and-drop & tap-to-swap state
  const [selectedSwapIdx, setSelectedSwapIdx] = useState<number | null>(null);
  const [dragFromIdx, setDragFromIdx] = useState<number | null>(null);
  const [dragOverIdx, setDragOverIdx] = useState<number | null>(null);

  // Live high-res strip preview rendering
  useEffect(() => {
    let cancelled = false;
    setIsRendering(true);

    const timer = window.setTimeout(async () => {
      try {
        const rendered = await renderPhotoStripCanvas(shots, config, {
          scale: 0.72,
        });
        if (cancelled) return;
        const target = previewCanvasRef.current;
        if (target) {
          target.width = rendered.width;
          target.height = rendered.height;
          const ctx = target.getContext('2d');
          ctx?.drawImage(rendered, 0, 0);
        }
      } finally {
        if (!cancelled) setIsRendering(false);
      }
    }, 45);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [shots, config]);

  const handleTapSlot = (idx: number) => {
    soundEngine.playSwitchClick();
    if (selectedSwapIdx === null) {
      setSelectedSwapIdx(idx);
    } else if (selectedSwapIdx === idx) {
      setSelectedSwapIdx(null);
    } else {
      onSwapShots(selectedSwapIdx, idx);
      setSelectedSwapIdx(null);
    }
  };

  const handleDragStart = (e: React.DragEvent, idx: number) => {
    setDragFromIdx(idx);
    e.dataTransfer.effectAllowed = 'move';
    e.dataTransfer.setData('text/plain', String(idx));
  };

  const handleDrop = (e: React.DragEvent, targetIdx: number) => {
    e.preventDefault();
    const fromIdx =
      dragFromIdx !== null ? dragFromIdx : Number(e.dataTransfer.getData('text/plain'));
    if (!Number.isNaN(fromIdx) && fromIdx !== targetIdx) {
      soundEngine.playSwitchClick();
      onSwapShots(fromIdx, targetIdx);
    }
    setDragFromIdx(null);
    setDragOverIdx(null);
    setSelectedSwapIdx(null);
  };

  return (
    <main className="flex-1 min-h-0 min-w-0 flex flex-col lg:flex-row lg:h-[calc(100dvh-3rem)] bg-[#F5F2EB] text-[#181816]">
      {/* =================================================================
          LEFT COLUMN: LIVE HIGH-RES STRIP INSPECTION TABLE
          min-w-0 flex-1 keeps preview centered without pushing right console off-screen
         ================================================================= */}
      <section className="min-w-0 lg:flex-1 bg-[#ECE7DC] border-b lg:border-b-0 lg:border-r border-[#D6D1C4] flex flex-col min-h-[250px] max-h-[38vh] lg:max-h-none lg:h-full">
        {/* Inspection Mat Header */}
        <div className="h-10 shrink-0 px-4 border-b border-[#D6D1C4] bg-[#F5F2EB] flex items-center justify-between gap-2 font-mono text-[11px]">
          <span className="text-[#181816] font-semibold truncate">
            DARKROOM PROOF · {template.name.toUpperCase()}
          </span>
          <span className="text-[#6B675E] shrink-0">
            {isRendering
              ? 'DEVELOPING...'
              : `${template.canvasWidth}×${template.canvasHeight}PX`}
          </span>
        </div>

        {/* Centered Live Rendered Strip Canvas */}
        <div
          className="flex-1 min-h-0 min-w-0 overflow-auto studio-scrollbar p-4 sm:p-6 lg:p-8 flex items-center justify-center"
          style={{
            backgroundImage:
              'radial-gradient(rgba(24,24,22,0.08) 1px, transparent 1px)',
            backgroundSize: '18px 18px',
          }}
        >
          <div className="relative inline-flex items-center justify-center max-w-full">
            <canvas
              ref={previewCanvasRef}
              className="max-h-[30vh] lg:max-h-[calc(100dvh-132px)] max-w-full w-auto h-auto block border border-[#2A2927]/20 shadow-[0_18px_42px_rgba(24,24,22,0.22)]"
            />
          </div>
        </div>
      </section>

      {/* =================================================================
          RIGHT COLUMN: TACTILE DARKROOM STUDIO CONSOLE
          Bounded width + min-w-0 + independent vertical scroll so ALL tools stay reachable
         ================================================================= */}
      <aside className="min-w-0 min-h-0 w-full lg:w-[440px] xl:w-[480px] shrink-0 flex-1 lg:flex-none lg:h-full flex flex-col bg-[#F5F2EB]">
        {/* Vertically Scrollable Workbench Controls */}
        <div className="flex-1 min-h-0 min-w-0 overflow-y-auto overscroll-contain studio-scrollbar p-4 sm:p-5 pb-10 space-y-5 pointer-events-auto">
          {/* 1. Reorder Shots (Drag-and-Drop / Tap-to-Swap + PC Horizontal Scroll Controls) */}
          <section className="min-w-0">
            <div className="flex items-center justify-between gap-2 mb-2">
              <h2 className="font-mono text-[11px] uppercase tracking-wider font-semibold flex items-center gap-1.5 text-[#181816]">
                <ArrowLeftRight className="w-3.5 h-3.5 text-[#D9381E] shrink-0" />
                <span>Reorder Shots</span>
              </h2>
              <span className="font-mono text-[10px] text-[#6B675E] shrink-0">
                {selectedSwapIdx !== null ? (
                  <span className="text-[#D9381E] font-semibold">
                    TAP TO SWAP #{selectedSwapIdx + 1}
                  </span>
                ) : (
                  'DRAG OR TAP TO SWAP'
                )}
              </span>
            </div>

            <HorizontalScrollStrip
              ariaLabel="Reorder shots"
              stepPx={200}
              disableDragPan
            >
              {Array.from({ length: template.shotCount }).map((_, idx) => {
                const shot = shots[idx] ?? null;
                const isSelected = selectedSwapIdx === idx;
                const isOver = dragOverIdx === idx;
                return (
                  <div
                    key={idx}
                    draggable={Boolean(shot)}
                    onDragStart={(e) => handleDragStart(e, idx)}
                    onDragOver={(e) => {
                      e.preventDefault();
                      setDragOverIdx(idx);
                    }}
                    onDragLeave={() => setDragOverIdx(null)}
                    onDrop={(e) => handleDrop(e, idx)}
                    onClick={() => handleTapSlot(idx)}
                    className={`relative shrink-0 w-24 sm:w-[104px] aspect-[4/3] border cursor-pointer select-none overflow-hidden transition-colors pointer-events-auto ${
                      isSelected
                        ? 'border-[#D9381E] ring-2 ring-[#D9381E]'
                        : isOver
                        ? 'border-[#181816] bg-[#E2DDD2]'
                        : 'border-[#D6D1C4] bg-[#FAF8F4] hover:border-[#181816]'
                    }`}
                  >
                    {shot ? (
                      <img
                        src={shot.previewDataUrl}
                        alt={`Slot ${idx + 1}`}
                        draggable={false}
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <div className="w-full h-full flex items-center justify-center font-mono text-[10px] text-[#8C877D]">
                        EMPTY
                      </div>
                    )}
                    <div className="absolute top-1 left-1 px-1.5 py-0.5 bg-[#181816]/85 text-[#F5F2EB] font-mono text-[9px] flex items-center gap-0.5">
                      <GripVertical className="w-2.5 h-2.5 opacity-70" />
                      <span>0{idx + 1}</span>
                    </div>
                  </div>
                );
              })}
            </HorizontalScrollStrip>
          </section>

          {/* 2. Paper & Frame Substrate Customizer (15 Substrates — Strip or Grid) */}
          <section className="pt-4 border-t border-[#D6D1C4] min-w-0">
            <div className="flex items-center justify-between gap-2 mb-2">
              <h2 className="font-mono text-[11px] uppercase tracking-wider font-semibold flex items-center gap-1.5 text-[#181816]">
                <Palette className="w-3.5 h-3.5 text-[#D9381E] shrink-0" />
                <span>Paper &amp; Frame Substrate</span>
              </h2>
              <div className="flex items-center gap-1.5 shrink-0">
                <span className="font-mono text-[10px] text-[#6B675E]">
                  {FRAME_STYLES.length} STOCKS
                </span>
                <button
                  type="button"
                  onClick={() => {
                    soundEngine.playSwitchClick();
                    setSubstrateViewMode((m) => (m === 'strip' ? 'grid' : 'strip'));
                  }}
                  title={
                    substrateViewMode === 'strip'
                      ? 'Show all 15 substrates in a grid'
                      : 'Switch to horizontal substrate strip'
                  }
                  className="p-1 border border-[#D6D1C4] hover:border-[#181816] bg-[#FAF8F4] text-[#181816] cursor-pointer pointer-events-auto"
                >
                  {substrateViewMode === 'strip' ? (
                    <LayoutGrid className="w-3.5 h-3.5" />
                  ) : (
                    <Rows3 className="w-3.5 h-3.5" />
                  )}
                </button>
              </div>
            </div>

            {substrateViewMode === 'strip' ? (
              <HorizontalScrollStrip ariaLabel="Paper and frame substrates" stepPx={240}>
                {FRAME_STYLES.map((frame) => {
                  const active = config.frameStyle === frame.id;
                  return (
                    <button
                      key={frame.id}
                      type="button"
                      onClick={() => {
                        soundEngine.playSwitchClick();
                        onUpdateConfig({ frameStyle: frame.id });
                      }}
                      className={`btn-tactile shrink-0 w-32 p-2.5 border text-left cursor-pointer transition-colors pointer-events-auto ${
                        active
                          ? 'border-[#181816] bg-[#181816] text-[#F5F2EB]'
                          : 'border-[#D6D1C4] bg-[#FAF8F4] text-[#181816] hover:border-[#181816]'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2 mb-1.5">
                        <SubstrateSwatch frameId={frame.id} bg={frame.swatchBg} accent={frame.swatchAccent} />
                        {active && <Check className="w-3.5 h-3.5 text-[#D9381E] shrink-0" />}
                      </div>
                      <div className="font-semibold text-xs leading-tight">
                        {frame.name}
                      </div>
                    </button>
                  );
                })}
              </HorizontalScrollStrip>
            ) : (
              <div className="grid grid-cols-3 gap-1.5 max-h-56 overflow-y-auto studio-scrollbar pr-1">
                {FRAME_STYLES.map((frame) => {
                  const active = config.frameStyle === frame.id;
                  return (
                    <button
                      key={frame.id}
                      type="button"
                      onClick={() => {
                        soundEngine.playSwitchClick();
                        onUpdateConfig({ frameStyle: frame.id });
                      }}
                      className={`btn-tactile p-2 border text-left cursor-pointer transition-colors pointer-events-auto min-w-0 ${
                        active
                          ? 'border-[#181816] bg-[#181816] text-[#F5F2EB]'
                          : 'border-[#D6D1C4] bg-[#FAF8F4] text-[#181816] hover:border-[#181816]'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-1 mb-1">
                        <SubstrateSwatch frameId={frame.id} bg={frame.swatchBg} accent={frame.swatchAccent} />
                        {active && <Check className="w-3 h-3 text-[#D9381E] shrink-0" />}
                      </div>
                      <div className="font-semibold text-[11px] leading-tight truncate">
                        {frame.shortName}
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </section>

          {/* 3. Post-Capture Color Film Stock (15 Filters — Horizontal Strip + Optional Grid Toggle) */}
          <section className="pt-4 border-t border-[#D6D1C4] min-w-0">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
              <h2 className="font-mono text-[11px] uppercase tracking-wider font-semibold flex items-center gap-1.5 text-[#181816]">
                <Sliders className="w-3.5 h-3.5 text-[#D9381E] shrink-0" />
                <span>Post-Capture Film Stock</span>
              </h2>

              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    soundEngine.playSwitchClick();
                    onUpdateConfig({ globalFilterId: 'per-shot' });
                  }}
                  className={`px-2 py-0.5 border font-mono text-[10px] uppercase cursor-pointer pointer-events-auto ${
                    config.globalFilterId === 'per-shot'
                      ? 'border-[#D9381E] bg-[#D9381E] text-[#F5F2EB]'
                      : 'border-[#D6D1C4] bg-[#FAF8F4] text-[#6B675E] hover:text-[#181816]'
                  }`}
                >
                  Keep Per-Shot
                </button>

                <button
                  type="button"
                  onClick={() => {
                    soundEngine.playSwitchClick();
                    setFilterViewMode((m) => (m === 'strip' ? 'grid' : 'strip'));
                  }}
                  title={
                    filterViewMode === 'strip'
                      ? 'Show all 15 film stocks in a grid'
                      : 'Switch to horizontal film strip'
                  }
                  className="p-1 border border-[#D6D1C4] hover:border-[#181816] bg-[#FAF8F4] text-[#181816] cursor-pointer pointer-events-auto"
                >
                  {filterViewMode === 'strip' ? (
                    <LayoutGrid className="w-3.5 h-3.5" />
                  ) : (
                    <Rows3 className="w-3.5 h-3.5" />
                  )}
                </button>
              </div>
            </div>

            {filterViewMode === 'strip' ? (
              <HorizontalScrollStrip ariaLabel="Post-capture film stocks" stepPx={260}>
                {FILM_FILTERS.map((flt) => {
                  const active = config.globalFilterId === flt.id;
                  return (
                    <button
                      key={flt.id}
                      type="button"
                      onClick={() => {
                        soundEngine.playSwitchClick();
                        onUpdateConfig({ globalFilterId: flt.id });
                      }}
                      className={`btn-tactile shrink-0 w-28 p-2 border text-left cursor-pointer transition-colors pointer-events-auto ${
                        active
                          ? 'border-[#181816] bg-[#181816] text-[#F5F2EB]'
                          : 'border-[#D6D1C4] bg-[#FAF8F4] text-[#181816] hover:border-[#181816]'
                      }`}
                    >
                      <div className="flex h-2.5 w-full border border-[#8C877D]/40 mb-1.5">
                        {flt.swatchColors.map((hex, i) => (
                          <span
                            key={i}
                            className="flex-1 h-full"
                            style={{ backgroundColor: hex }}
                          />
                        ))}
                      </div>
                      <div className="font-semibold text-[11px] truncate">{flt.name}</div>
                      <div
                        className={`font-mono text-[9px] ${
                          active ? 'text-[#D9381E]' : 'text-[#6B675E]'
                        }`}
                      >
                        {flt.code}
                      </div>
                    </button>
                  );
                })}
              </HorizontalScrollStrip>
            ) : (
              <div className="grid grid-cols-3 gap-1.5 max-h-56 overflow-y-auto studio-scrollbar pr-1">
                {FILM_FILTERS.map((flt) => {
                  const active = config.globalFilterId === flt.id;
                  return (
                    <button
                      key={flt.id}
                      type="button"
                      onClick={() => {
                        soundEngine.playSwitchClick();
                        onUpdateConfig({ globalFilterId: flt.id });
                      }}
                      className={`btn-tactile p-2 border text-left cursor-pointer transition-colors pointer-events-auto min-w-0 ${
                        active
                          ? 'border-[#181816] bg-[#181816] text-[#F5F2EB]'
                          : 'border-[#D6D1C4] bg-[#FAF8F4] text-[#181816] hover:border-[#181816]'
                      }`}
                    >
                      <div className="flex h-2 w-full border border-[#8C877D]/40 mb-1">
                        {flt.swatchColors.map((hex, i) => (
                          <span
                            key={i}
                            className="flex-1 h-full"
                            style={{ backgroundColor: hex }}
                          />
                        ))}
                      </div>
                      <div className="font-semibold text-[11px] truncate">{flt.name}</div>
                      <div
                        className={`font-mono text-[9px] ${
                          active ? 'text-[#D9381E]' : 'text-[#6B675E]'
                        }`}
                      >
                        {flt.code}
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </section>

          {/* 4. Custom Event Caption, Footer Imprint & Monospace Date Stamp */}
          <section className="pt-4 border-t border-[#D6D1C4] space-y-3 min-w-0">
            <h2 className="font-mono text-[11px] uppercase tracking-wider font-semibold flex items-center gap-1.5 text-[#181816]">
              <Type className="w-3.5 h-3.5 text-[#D9381E] shrink-0" />
              <span>Strip Stamp &amp; Caption</span>
            </h2>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <div className="min-w-0">
                <label className="block font-mono text-[10px] uppercase text-[#6B675E] mb-1">
                  Event Caption
                </label>
                <input
                  type="text"
                  maxLength={42}
                  value={config.caption}
                  onChange={(e) => onUpdateConfig({ caption: e.target.value })}
                  placeholder="e.g. Saturday Night Session"
                  className="w-full h-9 px-2.5 bg-[#FAF8F4] border border-[#D6D1C4] focus:border-[#181816] focus:outline-none text-sm text-[#181816] pointer-events-auto"
                />
              </div>

              <div className="min-w-0">
                <label className="block font-mono text-[10px] uppercase text-[#6B675E] mb-1">
                  Studio Footer Imprint
                </label>
                <input
                  type="text"
                  maxLength={28}
                  value={config.footerImprint}
                  onChange={(e) => onUpdateConfig({ footerImprint: e.target.value })}
                  placeholder="PHOTOBOOTH STUDIO"
                  className="w-full h-9 px-2.5 bg-[#FAF8F4] border border-[#D6D1C4] focus:border-[#181816] focus:outline-none font-mono text-xs uppercase text-[#181816] pointer-events-auto"
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
              <button
                type="button"
                onClick={() => {
                  soundEngine.playSwitchClick();
                  onUpdateConfig({ showDateStamp: !config.showDateStamp });
                }}
                className={`px-3 py-1.5 border font-mono text-[11px] flex items-center gap-2 cursor-pointer pointer-events-auto ${
                  config.showDateStamp
                    ? 'border-[#181816] bg-[#181816] text-[#F5F2EB]'
                    : 'border-[#D6D1C4] bg-[#FAF8F4] text-[#6B675E]'
                }`}
              >
                <Calendar className="w-3.5 h-3.5 text-[#D9381E]" />
                <span>DATE STAMP: {config.showDateStamp ? 'ON' : 'OFF'}</span>
              </button>

              {config.showDateStamp && (
                <input
                  type="text"
                  maxLength={18}
                  value={config.dateText}
                  onChange={(e) =>
                    onUpdateConfig({ dateText: e.target.value.toUpperCase() })
                  }
                  className="h-8 px-2.5 w-36 bg-[#FAF8F4] border border-[#D6D1C4] focus:border-[#181816] focus:outline-none font-mono text-xs uppercase text-right pointer-events-auto"
                />
              )}
            </div>
          </section>

          {/* 5. Freehand Doodle / Signature Pad */}
          <section className="pt-4 border-t border-[#D6D1C4] min-w-0">
            <DoodlePad
              strokes={config.doodleStrokes}
              defaultColor={frameSpec.defaultInkColor}
              backgroundColor={frameSpec.footerSurfaceHex}
              onChangeStrokes={(doodleStrokes) => onUpdateConfig({ doodleStrokes })}
            />
          </section>
        </div>

        {/* Sticky Bottom Darkroom Action Bar */}
        <div className="shrink-0 p-3.5 sm:px-5 border-t border-[#D6D1C4] bg-[#FAF8F4] flex items-center justify-between gap-3 z-20 pointer-events-auto">
          <button
            type="button"
            onClick={() => {
              soundEngine.playSwitchClick();
              onBackToBooth();
            }}
            className="btn-tactile h-11 px-3.5 border border-[#D6D1C4] hover:border-[#181816] bg-[#F5F2EB] font-mono text-xs uppercase flex items-center gap-2 cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Retake Booth</span>
          </button>

          <button
            type="button"
            onClick={() => {
              soundEngine.playSwitchClick();
              onProceedToPrint();
            }}
            className="btn-tactile h-11 px-5 bg-[#D9381E] hover:bg-[#C22F17] text-[#F5F2EB] border border-[#181816] font-bold text-sm flex items-center gap-2 cursor-pointer"
          >
            <Printer className="w-4 h-4" />
            <span>Print Strip</span>
            <ArrowRight className="w-4 h-4" />
          </button>
        </div>
      </aside>
    </main>
  );
}

function SubstrateSwatch({
  frameId,
  bg,
  accent,
}: {
  frameId: StripConfig['frameStyle'];
  bg: string;
  accent: string;
}) {
  let backgroundImage: string | undefined;
  if (frameId === 'blueprint-cyanotype') {
    backgroundImage =
      'linear-gradient(rgba(255,255,255,0.28) 1px, transparent 1px), linear-gradient(90deg, rgba(255,255,255,0.28) 1px, transparent 1px)';
  } else if (frameId === 'graph-engineering-pad') {
    backgroundImage =
      'linear-gradient(rgba(46,125,91,0.32) 1px, transparent 1px), linear-gradient(90deg, rgba(46,125,91,0.32) 1px, transparent 1px)';
  } else if (frameId === 'checkerboard-diner') {
    backgroundImage =
      'repeating-conic-gradient(#1C1C1C 0% 25%, #F2EFE9 0% 50%)';
  } else if (frameId === 'gingham-grid') {
    backgroundImage =
      'linear-gradient(90deg, rgba(201,74,56,0.28) 50%, transparent 50%), linear-gradient(rgba(201,74,56,0.28) 50%, transparent 50%)';
  } else if (frameId === 'composition-notebook') {
    backgroundImage =
      'radial-gradient(#F4F3EF 20%, transparent 22%), radial-gradient(#F4F3EF 18%, transparent 20%)';
  }

  return (
    <span
      className="w-7 h-4 border border-[#8C877D] inline-flex overflow-hidden shrink-0"
      style={{
        backgroundColor: bg,
        backgroundImage,
        backgroundSize:
          frameId === 'checkerboard-diner'
            ? '6px 6px'
            : frameId === 'composition-notebook'
            ? '5px 5px'
            : '6px 6px',
      }}
    >
      <span
        className="w-2 h-full ml-auto"
        style={{ backgroundColor: accent }}
      />
    </span>
  );
}
