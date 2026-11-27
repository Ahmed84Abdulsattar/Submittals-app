// Latency histogram with logarithmic buckets (about 1 % relative precision from 0.05 ms to 10 min): constant memory for
// hours of soak, mergeable across segments, and it yields the p95 autocannon does not report (it has p90 and p97.5).
const MIN_MS = 0.05;
const GROWTH = 1.01;
const LOG_GROWTH = Math.log(GROWTH);
const BUCKETS = Math.ceil(Math.log(600_000 / MIN_MS) / LOG_GROWTH) + 1;

export class Histogram {
  constructor() {
    this.counts = new Float64Array(BUCKETS);
    this.n = 0;
    this.sum = 0;
    this.max = 0;
    this.min = Number.POSITIVE_INFINITY;
  }

  record(ms) {
    const value = Math.max(ms, MIN_MS);
    const index = Math.min(BUCKETS - 1, Math.floor(Math.log(value / MIN_MS) / LOG_GROWTH));
    this.counts[index] += 1;
    this.n += 1;
    this.sum += ms;
    if (ms > this.max) this.max = ms;
    if (ms < this.min) this.min = ms;
  }

  merge(other) {
    for (let i = 0; i < BUCKETS; i += 1) this.counts[i] += other.counts[i];
    this.n += other.n;
    this.sum += other.sum;
    this.max = Math.max(this.max, other.max);
    this.min = Math.min(this.min, other.min);
    return this;
  }

  /** Upper edge of the bucket holding the p-th percentile (p in 0..100). */
  percentile(p) {
    if (this.n === 0) return null;
    const rank = Math.ceil((p / 100) * this.n);
    let seen = 0;
    for (let i = 0; i < BUCKETS; i += 1) {
      seen += this.counts[i];
      if (seen >= rank) return Math.min(MIN_MS * GROWTH ** (i + 1), this.max);
    }
    return this.max;
  }

  summary() {
    const round = (v) => (v === null ? null : Math.round(v * 10) / 10);
    return {
      count: this.n,
      mean: this.n === 0 ? null : round(this.sum / this.n),
      p50: round(this.percentile(50)),
      p90: round(this.percentile(90)),
      p95: round(this.percentile(95)),
      p99: round(this.percentile(99)),
      max: this.n === 0 ? null : round(this.max),
    };
  }
}
