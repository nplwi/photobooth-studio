import { useEffect, useRef, useState } from 'react';
import QRCode from 'qrcode';
import {
  ArrowLeft,
  Check,
  Download,
  Film,
  Image as ImageIcon,
  QrCode,
  RefreshCw,
  RotateCcw,
  Share2,
  Video,
} from 'lucide-react';
import { STRIP_TEMPLATE_MAP } from '../../data/strips';
import type { CapturedShot, StripConfig } from '../../types';
import { exportLiveStripGif, exportLiveStripWebM } from '../../utils/animatedExport';
import { soundEngine } from '../../utils/soundEffects';
import { renderPhotoStripCanvas } from '../../utils/stripRenderer';

interface PrintCounterProps {
  shots: Array<CapturedShot | null>;
  config: StripConfig;
  onBackToWorkbench: () => void;
  onStartNewSession: () => void;
}

function triggerBlobDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 4000);
}

export function PrintCounter({
  shots,
  config,
  onBackToWorkbench,
  onStartNewSession,
}: PrintCounterProps) {
  const template = STRIP_TEMPLATE_MAP[config.templateId];

  const [finalPngUrl, setFinalPngUrl] = useState<string | null>(null);
  const [finalCanvas, setFinalCanvas] = useState<HTMLCanvasElement | null>(null);
  const [dispenseKey, setDispenseKey] = useState(1);

  // Live Strip animated export states
  const [gifBusy, setGifBusy] = useState(false);
  const [gifProgress, setGifProgress] = useState(0);
  const [gifPreviewUrl, setGifPreviewUrl] = useState<string | null>(null);

  const [webmBusy, setWebmBusy] = useState(false);
  const [webmProgress, setWebmProgress] = useState(0);
  const [exportNote, setExportNote] = useState<string | null>(null);
  const [shareDone, setShareDone] = useState(false);

  // Client-side QR Code transfer state
  const qrCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const [qrTargetText, setQrTargetText] = useState(() => {
    const base =
      typeof window !== 'undefined' ? window.location.origin + window.location.pathname : 'https://photobooth.studio';
    return `${base}?strip=${config.templateId}&date=${encodeURIComponent(config.dateText)}`;
  });

  // Render high-res final canvas & play mechanical printer sound on entry
  useEffect(() => {
    let cancelled = false;
    soundEngine.playPrinterDispense();

    renderPhotoStripCanvas(shots, config, { scale: 1 }).then((canvas) => {
      if (cancelled) return;
      setFinalCanvas(canvas);
      setFinalPngUrl(canvas.toDataURL('image/png'));
    });

    return () => {
      cancelled = true;
    };
  }, [shots, config]);

  // Cleanup object URL for GIF preview on unmount
  useEffect(() => {
    return () => {
      if (gifPreviewUrl) URL.revokeObjectURL(gifPreviewUrl);
    };
  }, [gifPreviewUrl]);

  // Render crisp client-side QR Code whenever qrTargetText changes
  useEffect(() => {
    const canvas = qrCanvasRef.current;
    if (!canvas || !qrTargetText.trim()) return;
    QRCode.toCanvas(canvas, qrTargetText.trim(), {
      width: 148,
      margin: 1,
      color: {
        dark: '#181816',
        light: '#FAF8F4',
      },
    }).catch(() => {});
  }, [qrTargetText]);

  const stampSlug = `${config.templateId}-${config.dateText.replace(/\s+/g, '-').toLowerCase()}`;

  const handleDownloadPng = () => {
    if (!finalCanvas) return;
    soundEngine.playSwitchClick();
    finalCanvas.toBlob((blob) => {
      if (blob) triggerBlobDownload(blob, `photobooth-studio-${stampSlug}.png`);
    }, 'image/png');
  };

  const handleDownloadJpg = () => {
    if (!finalCanvas) return;
    soundEngine.playSwitchClick();
    finalCanvas.toBlob(
      (blob) => {
        if (blob) triggerBlobDownload(blob, `photobooth-studio-${stampSlug}.jpg`);
      },
      'image/jpeg',
      0.95
    );
  };

  const handleExportGif = async () => {
    if (gifBusy) return;
    soundEngine.playSwitchClick();
    setGifBusy(true);
    setGifProgress(5);
    setExportNote(null);
    try {
      const blob = await exportLiveStripGif(shots, config, (pct) =>
        setGifProgress(pct)
      );
      if (gifPreviewUrl) URL.revokeObjectURL(gifPreviewUrl);
      const url = URL.createObjectURL(blob);
      setGifPreviewUrl(url);
      triggerBlobDownload(blob, `photobooth-live-${stampSlug}.gif`);
      setExportNote('Animated Live Strip GIF downloaded.');
    } catch (err) {
      setExportNote(
        err instanceof Error ? err.message : 'Could not encode animated GIF.'
      );
    } finally {
      setGifBusy(false);
    }
  };

  const handleExportWebM = async () => {
    if (webmBusy) return;
    soundEngine.playSwitchClick();
    setWebmBusy(true);
    setWebmProgress(5);
    setExportNote(null);
    try {
      const blob = await exportLiveStripWebM(shots, config, (pct) =>
        setWebmProgress(pct)
      );
      triggerBlobDownload(blob, `photobooth-live-${stampSlug}.webm`);
      setExportNote('Live Strip WebM video downloaded.');
    } catch (err) {
      setExportNote(
        err instanceof Error
          ? err.message
          : 'WebM MediaRecorder is unavailable on this browser.'
      );
    } finally {
      setWebmBusy(false);
    }
  };

  const handleNativeShare = async () => {
    if (!finalCanvas) return;
    soundEngine.playSwitchClick();
    finalCanvas.toBlob(async (blob) => {
      if (!blob) return;
      const file = new File([blob], `photobooth-studio-${stampSlug}.png`, {
        type: 'image/png',
      });
      if (navigator.share && navigator.canShare?.({ files: [file] })) {
        try {
          await navigator.share({
            title: 'Photobooth Studio Strip',
            text: config.caption || 'Shot at Photobooth Studio',
            files: [file],
          });
          setShareDone(true);
          window.setTimeout(() => setShareDone(false), 2500);
          return;
        } catch {
          // User canceled share sheet
          return;
        }
      }
      // Fallback: copy strip image to clipboard if available
      if (navigator.clipboard && 'ClipboardItem' in window) {
        try {
          await navigator.clipboard.write([
            new ClipboardItem({ 'image/png': blob }),
          ]);
          setShareDone(true);
          setExportNote('Strip PNG copied to clipboard.');
          window.setTimeout(() => setShareDone(false), 2500);
          return;
        } catch {
          // Ignore clipboard denial
        }
      }
      triggerBlobDownload(blob, `photobooth-studio-${stampSlug}.png`);
    }, 'image/png');
  };

  const handleReDispense = () => {
    soundEngine.playPrinterDispense();
    setDispenseKey((k) => k + 1);
  };

  const hasMotionBuffer = shots.some((s) => (s?.motionFrames?.length ?? 0) > 1);

  return (
    <main className="flex-1 overflow-y-auto bg-[#F5F2EB] text-[#181816]">
      <div className="max-w-6xl mx-auto px-4 sm:px-8 py-6 sm:py-9 grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        {/* =================================================================
            LEFT: MECHANICAL THERMAL PRINTER DISPENSER CHASSIS
           ================================================================= */}
        <section className="lg:col-span-6 flex flex-col items-center">
          {/* Printer Head Slot Housing */}
          <div className="w-full max-w-md border border-[#2A2927] bg-[#181816] text-[#F5F2EB] p-4 relative z-20 shadow-[0_8px_20px_rgba(24,24,22,0.22)]">
            <div className="flex items-center justify-between font-mono text-[11px]">
              <div className="flex items-center gap-2">
                <span className="w-2 h-2 rounded-full bg-[#4BB543]" />
                <span className="tracking-wider">THERMAL DISPENSER · READY</span>
              </div>
              <button
                type="button"
                onClick={handleReDispense}
                className="px-2 py-0.5 border border-[#3A3835] hover:border-[#F5F2EB] text-[10px] text-[#C8C2B4] hover:text-[#F5F2EB] flex items-center gap-1 cursor-pointer"
                title="Replay paper dispenser animation"
              >
                <RefreshCw className="w-2.5 h-2.5" />
                REPLAY
              </button>
            </div>

            <div className="mt-3 text-[10px] font-mono text-[#8C877D] flex items-center justify-between">
              <span>STOCK: {template.filmCode}</span>
              <span>300 DPI ARCHIVAL</span>
            </div>

            {/* Recessed Physical Paper Slot */}
            <div className="mt-3 h-3.5 bg-[#090908] border border-[#353330] shadow-inner relative">
              <div className="absolute inset-x-2 top-1/2 -translate-y-1/2 h-[2px] bg-[#242320]" />
            </div>
          </div>

          {/* Dispenser Chute (clips strip while sliding smoothly out of the printer slot) */}
          <div className="w-full max-w-md overflow-hidden pt-0 pb-8 px-4 flex justify-center -mt-1.5 relative z-10">
            <div
              key={dispenseKey}
              className="animate-paper-dispense inline-flex flex-col items-center"
            >
              {gifPreviewUrl ? (
                <div className="relative">
                  <img
                    src={gifPreviewUrl}
                    alt="Animated Live Strip Preview"
                    className="max-h-[540px] w-auto border border-[#2A2927]/25 shadow-[0_18px_36px_rgba(24,24,22,0.24)]"
                  />
                  <span className="absolute top-2 right-2 bg-[#D9381E] text-[#F5F2EB] font-mono text-[9px] px-1.5 py-0.5 uppercase">
                    LIVE GIF PREVIEW
                  </span>
                </div>
              ) : finalPngUrl ? (
                <img
                  src={finalPngUrl}
                  alt="Printed Photo Strip"
                  className="max-h-[540px] w-auto border border-[#2A2927]/25 shadow-[0_18px_36px_rgba(24,24,22,0.24)]"
                />
              ) : (
                <div className="w-56 h-96 border border-[#D6D1C4] bg-[#FAF8F4] flex items-center justify-center font-mono text-xs text-[#6B675E]">
                  PRINTING STRIP...
                </div>
              )}
            </div>
          </div>
        </section>

        {/* =================================================================
            RIGHT: PRINT & SHARE COUNTER CONTROLS
           ================================================================= */}
        <section className="lg:col-span-6 space-y-5">
          <div className="border-b border-[#D6D1C4] pb-4">
            <div className="font-mono text-[11px] uppercase tracking-widest text-[#D9381E]">
              PRINT COUNTER · 100% ON-DEVICE
            </div>
            <h1 className="text-3xl font-extrabold tracking-tight mt-1">
              Your Strip Is Ready
            </h1>
            <p className="mt-1.5 text-sm text-[#4D4942]">
              Export your high-resolution static print or encode the 1.5-second pre-shutter
              motion buffer into an animated Live Strip.
            </p>
          </div>

          {/* 1. High-Res Static Print Downloads */}
          <div className="border border-[#D6D1C4] bg-[#FAF8F4] p-4 space-y-3">
            <div className="font-mono text-[11px] uppercase tracking-wider font-semibold text-[#181816] flex items-center justify-between">
              <span className="flex items-center gap-1.5">
                <ImageIcon className="w-3.5 h-3.5 text-[#D9381E]" />
                Archival Print Export
              </span>
              <span className="text-[#6B675E]">
                {template.canvasWidth}×{template.canvasHeight}px
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              <button
                type="button"
                disabled={!finalCanvas}
                onClick={handleDownloadPng}
                className="btn-tactile h-11 px-4 bg-[#D9381E] hover:bg-[#C22F17] text-[#F5F2EB] border border-[#181816] font-mono text-xs uppercase font-semibold flex items-center justify-center gap-2 cursor-pointer disabled:opacity-40"
              >
                <Download className="w-4 h-4" />
                <span>PNG (HD)</span>
              </button>

              <button
                type="button"
                disabled={!finalCanvas}
                onClick={handleDownloadJpg}
                className="btn-tactile h-11 px-4 bg-[#181816] hover:bg-[#2A2927] text-[#F5F2EB] border border-[#181816] font-mono text-xs uppercase flex items-center justify-center gap-2 cursor-pointer disabled:opacity-40"
              >
                <Download className="w-4 h-4" />
                <span>JPG (95%)</span>
              </button>

              <button
                type="button"
                disabled={!finalCanvas}
                onClick={handleNativeShare}
                className="btn-tactile h-11 px-4 bg-[#FAF8F4] hover:bg-[#ECE7DC] text-[#181816] border border-[#181816] font-mono text-xs uppercase flex items-center justify-center gap-2 cursor-pointer disabled:opacity-40"
              >
                {shareDone ? (
                  <>
                    <Check className="w-4 h-4 text-[#D9381E]" />
                    <span>SHARED</span>
                  </>
                ) : (
                  <>
                    <Share2 className="w-4 h-4" />
                    <span>SHARE / COPY</span>
                  </>
                )}
              </button>
            </div>
          </div>

          {/* 2. Live Strip Animated GIF & WebM Export */}
          <div className="border border-[#D6D1C4] bg-[#FAF8F4] p-4 space-y-3">
            <div className="font-mono text-[11px] uppercase tracking-wider font-semibold text-[#181816] flex items-center justify-between">
              <span className="flex items-center gap-1.5">
                <Film className="w-3.5 h-3.5 text-[#D9381E]" />
                Live Strip Motion Export (1.5s Buffer)
              </span>
              <span className="text-[#6B675E]">
                {hasMotionBuffer ? 'MOTION CAPTURED' : 'STILL FRAMES'}
              </span>
            </div>

            <p className="text-xs text-[#6B675E] leading-relaxed">
              Animates every slot simultaneously using the 1.5-second motion burst recorded
              just before each shutter click.
            </p>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <button
                type="button"
                disabled={gifBusy || !finalCanvas}
                onClick={handleExportGif}
                className="btn-tactile h-11 px-4 bg-[#F5F2EB] hover:bg-[#181816] hover:text-[#F5F2EB] text-[#181816] border border-[#181816] font-mono text-xs uppercase flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
              >
                <Film className="w-4 h-4 text-[#D9381E]" />
                <span>{gifBusy ? `ENCODING GIF ${gifProgress}%` : 'EXPORT LIVE GIF'}</span>
              </button>

              <button
                type="button"
                disabled={webmBusy || !finalCanvas}
                onClick={handleExportWebM}
                className="btn-tactile h-11 px-4 bg-[#F5F2EB] hover:bg-[#181816] hover:text-[#F5F2EB] text-[#181816] border border-[#181816] font-mono text-xs uppercase flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
              >
                <Video className="w-4 h-4 text-[#D9381E]" />
                <span>
                  {webmBusy ? `RECORDING WEBM ${webmProgress}%` : 'EXPORT LIVE WEBM'}
                </span>
              </button>
            </div>

            {(gifBusy || webmBusy) && (
              <div className="w-full h-1.5 bg-[#E2DDD2] overflow-hidden">
                <div
                  className="h-full bg-[#D9381E] transition-all duration-150"
                  style={{ width: `${gifBusy ? gifProgress : webmProgress}%` }}
                />
              </div>
            )}

            {exportNote && (
              <div className="font-mono text-[11px] text-[#181816] bg-[#ECE7DC] border border-[#D6D1C4] px-3 py-2">
                {exportNote}
              </div>
            )}
          </div>

          {/* 3. Client-Side Quick-Transfer QR Code */}
          <div className="border border-[#D6D1C4] bg-[#FAF8F4] p-4">
            <div className="flex flex-col sm:flex-row gap-4 items-start sm:items-center">
              <div className="shrink-0 p-2 border border-[#181816] bg-[#FAF8F4]">
                <canvas ref={qrCanvasRef} className="block w-[132px] h-[132px]" />
              </div>

              <div className="flex-1 space-y-2 min-w-0">
                <div className="font-mono text-[11px] uppercase tracking-wider font-semibold flex items-center gap-1.5">
                  <QrCode className="w-3.5 h-3.5 text-[#D9381E]" />
                  Client-Side QR Code Generator
                </div>
                <p className="text-xs text-[#6B675E] leading-relaxed">
                  Scan to open Photobooth Studio on your phone, or paste any personal cloud
                  / AirDrop / LAN share URL below to generate an instant scannable transfer QR —
                  zero third-party uploads.
                </p>
                <input
                  type="text"
                  value={qrTargetText}
                  onChange={(e) => setQrTargetText(e.target.value)}
                  placeholder="Paste URL or studio note to encode as QR"
                  className="w-full h-8 px-2.5 bg-[#F5F2EB] border border-[#D6D1C4] focus:border-[#181816] focus:outline-none font-mono text-[11px] text-[#181816]"
                />
              </div>
            </div>
          </div>

          {/* Navigation Actions */}
          <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
            <button
              type="button"
              onClick={() => {
                soundEngine.playSwitchClick();
                onBackToWorkbench();
              }}
              className="btn-tactile h-11 px-4 border border-[#D6D1C4] hover:border-[#181816] bg-[#FAF8F4] font-mono text-xs uppercase flex items-center gap-2 cursor-pointer"
            >
              <ArrowLeft className="w-4 h-4" />
              <span>Back to Darkroom</span>
            </button>

            <button
              type="button"
              onClick={() => {
                soundEngine.playSwitchClick();
                onStartNewSession();
              }}
              className="btn-tactile h-11 px-5 border border-[#181816] bg-[#181816] hover:bg-[#2A2927] text-[#F5F2EB] font-mono text-xs uppercase flex items-center gap-2 cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5 text-[#D9381E]" />
              <span>Start New Strip</span>
            </button>
          </div>
        </section>
      </div>
    </main>
  );
}
