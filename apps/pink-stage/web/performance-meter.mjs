export class PerformanceMeter {
  constructor(now = () => performance.now()) {
    this.now = now;
    this.reset();
    this.stop();
  }
  reset() {
    this.statsCache = new WeakMap();
    this.startedAt = this.now();
    this.frames = [];
    this.results = [];
    this.compute = [];
    this.roundTrip = [];
    this.relay = [];
    this.skipped = 0;
    this.noFace = 0;
    this.resultCount = 0;
    this.stoppedAt = null;
  }
  stop() {
    this.stoppedAt = this.now();
    this.frames = [];
    this.results = [];
  }
  frame() {
    this.stoppedAt = null;
    const now = this.now();
    this.frames.push(now);
    this.trim(this.frames, now);
  }
  result({ computeMs, roundTripMs, faces = 0 } = {}) {
    const now = this.now();
    this.results.push(now);
    this.trim(this.results, now);
    this.resultCount++;
    if (!faces) this.noFace++;
    this.sample(this.compute, computeMs);
    this.sample(this.roundTrip, roundTripMs);
  }
  relayed(ms) {
    this.sample(this.relay, ms);
  }
  skip() {
    this.skipped++;
  }
  sample(values, n) {
    if (typeof n !== "number" || !Number.isFinite(n) || n < 0) return;
    this.statsCache.delete(values);
    values.push(Math.min(60000, n));
    if (values.length > 120) values.shift();
  }
  trim(values, now) {
    while (values.length && now - values[0] > 2000) values.shift();
    if (values.length > 240) values.splice(0, values.length - 240);
  }
  rate(values, now) {
    this.trim(values, now);
    return values.length < 2
      ? 0
      : Math.round(
          ((values.length - 1) * 10000) /
            Math.max(1, values.at(-1) - values[0]),
        ) / 10;
  }
  stats(values) {
    if (!values.length) return null;
    const cached = this.statsCache.get(values);
    if (cached) return cached;
    const sorted = [...values].sort((a, b) => a - b);
    const stats = {
      average:
        Math.round(
          (values.reduce((sum, n) => sum + n, 0) / values.length) * 10,
        ) / 10,
      p95:
        Math.round(
          sorted[
            Math.min(sorted.length - 1, Math.ceil(sorted.length * 0.95) - 1)
          ] * 10,
        ) / 10,
      samples: values.length,
    };
    this.statsCache.set(values, stats);
    return stats;
  }
  snapshot() {
    const now = this.now();
    return {
      uptimeSeconds: Math.max(
        0,
        Math.round(((this.stoppedAt ?? now) - this.startedAt) / 1000),
      ),
      inputFps: this.stoppedAt === null ? this.rate(this.frames, now) : 0,
      inferenceFps: this.stoppedAt === null ? this.rate(this.results, now) : 0,
      computeMs: this.stats(this.compute),
      roundTripMs: this.stats(this.roundTrip),
      relayMs: this.stats(this.relay),
      skipped: this.skipped,
      results: this.resultCount,
      noFacePercent: this.resultCount
        ? Math.round((this.noFace / this.resultCount) * 100)
        : null,
    };
  }
}
