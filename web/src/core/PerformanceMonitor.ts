export interface FrameMetrics {
  fps: number;
  p50: number;
  p95: number;
  p99: number;
  updateMs: number;
  renderMs: number;
  cpuMs: number;
  longFrames: number;
  seconds: number;
}

/** Frame intervals are wall time; simulation clamping must never hide a stall. */
export class PerformanceMonitor {
  private intervals: number[] = [];
  private elapsed = 0;
  private updateTotal = 0;
  private renderTotal = 0;

  reset() {
    this.intervals.length = 0;
    this.elapsed = this.updateTotal = this.renderTotal = 0;
  }

  record(dt: number, updateMs: number, renderMs: number): FrameMetrics | null {
    if (!Number.isFinite(dt) || dt <= 0) return null;
    this.intervals.push(dt * 1000);
    this.elapsed += dt;
    this.updateTotal += Math.max(0, updateMs);
    this.renderTotal += Math.max(0, renderMs);
    if (this.elapsed < 1 - 1e-9) return null;
    const sorted = this.intervals.sort((a, b) => a - b);
    const count = sorted.length;
    const percentile = (p: number) => sorted[Math.max(0, Math.ceil(count * p) - 1)];
    const result: FrameMetrics = {
      fps: count / this.elapsed,
      p50: percentile(0.5), p95: percentile(0.95), p99: percentile(0.99),
      updateMs: this.updateTotal / count,
      renderMs: this.renderTotal / count,
      cpuMs: (this.updateTotal + this.renderTotal) / count,
      longFrames: sorted.filter(ms => ms > 50).length,
      seconds: this.elapsed,
    };
    this.reset();
    return result;
  }
}

/** Conservative hysteresis: tolerate isolated spikes, avoid raising scale on a jittery average. */
export class ResolutionGovernor {
  private slowSeconds = 0;
  private fastSeconds = 0;

  reset() { this.slowSeconds = this.fastSeconds = 0; }

  next(frame: FrameMetrics, scale: number): number {
    // A first-frame load or tab-resume stall gives no sustained rendering evidence.
    if (frame.fps < 2 && frame.p95 >= 1000) { this.reset(); return scale; }
    const evidence = Math.min(1, frame.seconds);
    // 16.6ms is the target, but allow 60Hz rAF quantization (~16.67ms).
    // Small over-budget windows count only when CPU submission is also busy.
    const overBudget = frame.p95 > 17.2 || (frame.p95 > 16.6 && frame.cpuMs > 12);
    if (frame.fps < 55 || overBudget) {
      this.slowSeconds += evidence;
      this.fastSeconds = 0;
    } else if (frame.fps > 58 && frame.p95 < 17.2 && frame.cpuMs < 10) {
      // A 60 Hz display has a 16.7 ms floor: requiring <14 ms prevents recovery there.
      this.fastSeconds += evidence;
      this.slowSeconds = 0;
    } else this.reset();
    if (this.slowSeconds >= 1 && scale > 0.6) {
      this.reset();
      return Math.max(0.6, +(scale - 0.05).toFixed(2));
    }
    if (this.fastSeconds >= 6 && scale < 1) {
      this.reset();
      return Math.min(1, +(scale + 0.05).toFixed(2));
    }
    return scale;
  }
}
