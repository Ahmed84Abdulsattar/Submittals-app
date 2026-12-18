import type { EvaluatedLog } from '../domain/evaluated-log';

/** Rows kept per process: about 1.5 to 2 KB each with their calculated columns, so 250 MB at most (container: 2 GiB). */
export const LOG_CACHE_MAX_ROWS = 120_000;
/** A safety net only: the stamp already changes with every write. */
const MAX_AGE_MS = 10 * 60_000;

interface Entry {
  readonly stamp: string;
  readonly log: EvaluatedLog;
  readonly storedAt: number;
}

/** A log without rows still takes a place. */
const weightOf = (log: EvaluatedLog): number => Math.max(1, log.views.length);

/**
 * Evaluated logs by project + log type, the longest unused one dropped first (ADR-0020). An entry answers only for the
 * exact stamp it was stored under: another version of the log, other settings or another day is a miss.
 */
export class LogCache {
  private readonly entries = new Map<string, Entry>();
  private rows = 0;

  constructor(private readonly maxRows: number = LOG_CACHE_MAX_ROWS) {}

  get(key: string, stamp: string, now: number): EvaluatedLog | null {
    const entry = this.entries.get(key);
    if (entry === undefined || entry.stamp !== stamp || now - entry.storedAt > MAX_AGE_MS) return null;
    this.entries.delete(key);
    this.entries.set(key, entry);
    return entry.log;
  }

  put(key: string, stamp: string, log: EvaluatedLog, now: number): void {
    this.drop(key);
    if (weightOf(log) > this.maxRows) return;
    this.entries.set(key, { stamp, log, storedAt: now });
    this.rows += weightOf(log);
    for (const oldest of this.entries.keys()) {
      if (this.rows <= this.maxRows) break;
      this.drop(oldest);
    }
  }

  private drop(key: string): void {
    const entry = this.entries.get(key);
    if (entry === undefined) return;
    this.entries.delete(key);
    this.rows -= weightOf(entry.log);
  }
}
