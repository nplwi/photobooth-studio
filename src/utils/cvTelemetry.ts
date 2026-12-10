import type { ArEffectId, SmoothingPreset } from '../types';

export interface TelemetrySample {
  timestampMs: number;
  fps: number;
  inferenceMs: number;
  arRenderMs: number;
  faceCount: number;
  poseSource: 'matrix' | 'heuristic' | 'none';
}

export interface MetricStats {
  avg: number;
  min: number;
  max: number;
  p95: number;
}

export interface TelemetrySummary {
  sampleCount: number;
  fps: MetricStats;
  inferenceMs: MetricStats;
  arRenderMs: MetricStats;
  latest: TelemetrySample | null;
}

export interface TelemetrySessionMetadata {
  sourceMode: 'camera' | 'simulator';
  arEffectId: ArEffectId;
  smoothingPreset: SmoothingPreset;
  videoResolution: string;
}

function computeStats(values: number[]): MetricStats {
  if (values.length === 0) {
    return { avg: 0, min: 0, max: 0, p95: 0 };
  }
  const sorted = [...values].sort((a, b) => a - b);
  let sum = 0;
  for (let i = 0; i < sorted.length; i++) {
    sum += sorted[i];
  }
  const p95Idx = Math.min(sorted.length - 1, Math.floor(sorted.length * 0.95));
  return {
    avg: sum / sorted.length,
    min: sorted[0],
    max: sorted[sorted.length - 1],
    p95: sorted[p95Idx],
  };
}

class CvTelemetryTracker {
  private readonly maxSamples = 300;
  private samples: TelemetrySample[] = [];
  private lastFrameTimestamp: number | null = null;
  private smoothedFps = 0;

  public reset() {
    this.samples = [];
    this.lastFrameTimestamp = null;
    this.smoothedFps = 0;
  }

  public recordFrame(params: {
    nowMs: number;
    inferenceMs: number;
    arRenderMs: number;
    faceCount: number;
    poseSource: 'matrix' | 'heuristic' | 'none';
  }) {
    let instantFps = this.smoothedFps;
    if (this.lastFrameTimestamp !== null) {
      const dt = params.nowMs - this.lastFrameTimestamp;
      if (dt > 1 && dt < 1000) {
        instantFps = 1000 / dt;
        this.smoothedFps =
          this.smoothedFps === 0 ? instantFps : this.smoothedFps * 0.85 + instantFps * 0.15;
      }
    }
    this.lastFrameTimestamp = params.nowMs;

    if (this.smoothedFps <= 0) return;

    const sample: TelemetrySample = {
      timestampMs: Math.round(params.nowMs),
      fps: Number(this.smoothedFps.toFixed(1)),
      inferenceMs: Number(params.inferenceMs.toFixed(2)),
      arRenderMs: Number(params.arRenderMs.toFixed(2)),
      faceCount: params.faceCount,
      poseSource: params.poseSource,
    };

    this.samples.push(sample);
    if (this.samples.length > this.maxSamples) {
      this.samples.shift();
    }
  }

  public getSummary(): TelemetrySummary {
    const latest =
      this.samples.length > 0 ? this.samples[this.samples.length - 1] : null;
    return {
      sampleCount: this.samples.length,
      fps: computeStats(this.samples.map((s) => s.fps)),
      inferenceMs: computeStats(this.samples.map((s) => s.inferenceMs)),
      arRenderMs: computeStats(this.samples.map((s) => s.arRenderMs)),
      latest,
    };
  }

  public toJSON(meta: TelemetrySessionMetadata): string {
    return JSON.stringify(
      {
        exportedAt: new Date().toISOString(),
        metadata: meta,
        summary: this.getSummary(),
        samples: this.samples,
      },
      null,
      2
    );
  }

  public toCSV(): string {
    const header = 'timestampMs,fps,inferenceMs,arRenderMs,faceCount,poseSource';
    const rows = this.samples.map(
      (s) =>
        `${s.timestampMs},${s.fps},${s.inferenceMs},${s.arRenderMs},${s.faceCount},${s.poseSource}`
    );
    return [header, ...rows].join('\n');
  }

  public downloadTelemetry(format: 'json' | 'csv', meta: TelemetrySessionMetadata) {
    const content = format === 'json' ? this.toJSON(meta) : this.toCSV();
    const mime = format === 'json' ? 'application/json' : 'text/csv;charset=utf-8';
    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `photobooth-cv-telemetry-${Date.now()}.${format}`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    window.setTimeout(() => URL.revokeObjectURL(url), 3000);
  }
}

export const cvTelemetry = new CvTelemetryTracker();
