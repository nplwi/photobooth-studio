import React, { useEffect, useRef, useState } from 'react';
import { PenTool, Trash2, Undo2 } from 'lucide-react';
import type { DoodleStroke } from '../../types';
import { soundEngine } from '../../utils/soundEffects';

interface DoodlePadProps {
  strokes: DoodleStroke[];
  defaultColor: string;
  backgroundColor: string;
  onChangeStrokes: (strokes: DoodleStroke[]) => void;
}

const INK_SWATCHES = [
  { label: 'Carbon', hex: '#181816' },
  { label: 'Shutter Red', hex: '#D9381E' },
  { label: 'Archival Cream', hex: '#F5F2EB' },
  { label: 'Amber Gold', hex: '#D98A2B' },
  { label: 'Prussian Blue', hex: '#254C78' },
];

const BRUSH_SIZES = [
  { label: 'FINE', width: 3 },
  { label: 'MED', width: 6 },
  { label: 'BOLD', width: 10 },
];

export function DoodlePad({
  strokes,
  defaultColor,
  backgroundColor,
  onChangeStrokes,
}: DoodlePadProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [inkColor, setInkColor] = useState(defaultColor);
  const [brushWidth, setBrushWidth] = useState(6);
  const drawingRef = useRef(false);
  const activeStrokeRef = useRef<DoodleStroke | null>(null);

  // Sync ink color when user changes to dark/light frame style
  useEffect(() => {
    setInkColor(defaultColor);
  }, [defaultColor]);

  // Redraw pad whenever strokes or substrate background changes
  const redraw = (liveStroke?: DoodleStroke | null) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const w = canvas.width;
    const h = canvas.height;
    ctx.clearRect(0, 0, w, h);

    // Background tint matching selected strip frame
    ctx.fillStyle = backgroundColor;
    ctx.fillRect(0, 0, w, h);

    // Subtle signing baseline guide
    ctx.strokeStyle = 'rgba(130, 124, 114, 0.28)';
    ctx.setLineDash([4, 4]);
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(16, h * 0.72);
    ctx.lineTo(w - 16, h * 0.72);
    ctx.stroke();
    ctx.setLineDash([]);

    const allStrokes = liveStroke ? [...strokes, liveStroke] : strokes;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    for (const s of allStrokes) {
      if (s.points.length < 2) continue;
      ctx.strokeStyle = s.color;
      ctx.lineWidth = s.width * 0.65;
      ctx.beginPath();
      s.points.forEach((pt, idx) => {
        const px = pt.x * w;
        const py = pt.y * h;
        if (idx === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      });
      ctx.stroke();
    }
  };

  useEffect(() => {
    redraw(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [strokes, backgroundColor]);

  const getNormalizedPoint = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    return {
      x: Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width)),
      y: Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height)),
    };
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    drawingRef.current = true;
    const pt = getNormalizedPoint(e);
    activeStrokeRef.current = {
      points: [pt],
      color: inkColor,
      width: brushWidth,
    };
    redraw(activeStrokeRef.current);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!drawingRef.current || !activeStrokeRef.current) return;
    const pt = getNormalizedPoint(e);
    activeStrokeRef.current.points.push(pt);
    redraw(activeStrokeRef.current);
  };

  const handlePointerUp = () => {
    if (!drawingRef.current || !activeStrokeRef.current) return;
    drawingRef.current = false;
    const finished = activeStrokeRef.current;
    activeStrokeRef.current = null;
    if (finished.points.length >= 2) {
      onChangeStrokes([...strokes, finished]);
    }
  };

  return (
    <div className="border border-[#D6D1C4] bg-[#FAF8F4] min-w-0 pointer-events-auto">
      {/* Pad Controls Bar */}
      <div className="px-3 py-2 border-b border-[#D6D1C4] flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5">
          <PenTool className="w-3.5 h-3.5 text-[#D9381E]" />
          <span className="font-mono text-[10px] uppercase tracking-wider font-semibold text-[#181816]">
            Signature / Doodle Margin
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Ink Swatches */}
          <div className="flex items-center gap-1">
            {INK_SWATCHES.map((sw) => (
              <button
                key={sw.hex}
                type="button"
                title={sw.label}
                onClick={() => {
                  soundEngine.playSwitchClick();
                  setInkColor(sw.hex);
                }}
                className={`w-4 h-4 border cursor-pointer transition-transform ${
                  inkColor === sw.hex
                    ? 'border-[#D9381E] scale-110 ring-1 ring-[#D9381E]'
                    : 'border-[#9A958B]'
                }`}
                style={{ backgroundColor: sw.hex }}
              />
            ))}
          </div>

          {/* Brush Thickness */}
          <div className="flex border border-[#D6D1C4] font-mono text-[9px]">
            {BRUSH_SIZES.map((b) => (
              <button
                key={b.label}
                type="button"
                onClick={() => {
                  soundEngine.playSwitchClick();
                  setBrushWidth(b.width);
                }}
                className={`px-1.5 py-0.5 cursor-pointer ${
                  brushWidth === b.width
                    ? 'bg-[#181816] text-[#F5F2EB]'
                    : 'bg-[#FAF8F4] text-[#6B675E] hover:text-[#181816]'
                }`}
              >
                {b.label}
              </button>
            ))}
          </div>

          {/* Undo & Clear */}
          <button
            type="button"
            disabled={strokes.length === 0}
            onClick={() => {
              soundEngine.playSwitchClick();
              onChangeStrokes(strokes.slice(0, -1));
            }}
            className="p-1 border border-[#D6D1C4] hover:border-[#181816] disabled:opacity-35 cursor-pointer"
            title="Undo last stroke"
          >
            <Undo2 className="w-3 h-3" />
          </button>
          <button
            type="button"
            disabled={strokes.length === 0}
            onClick={() => {
              soundEngine.playSwitchClick();
              onChangeStrokes([]);
            }}
            className="p-1 border border-[#D6D1C4] hover:border-[#D9381E] hover:text-[#D9381E] disabled:opacity-35 cursor-pointer"
            title="Clear signature pad"
          >
            <Trash2 className="w-3 h-3" />
          </button>
        </div>
      </div>

      {/* Interactive Freehand Canvas */}
      <div className="relative">
        <canvas
          ref={canvasRef}
          width={480}
          height={130}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerUp}
          className="w-full h-[112px] block cursor-crosshair touch-none"
        />
        {strokes.length === 0 && (
          <div className="absolute inset-0 pointer-events-none flex items-center justify-center">
            <span className="font-mono text-[10px] uppercase tracking-widest text-[#8C877D]/80">
              Sign or doodle here for the bottom strip margin
            </span>
          </div>
        )}
      </div>
    </div>
  );
}
