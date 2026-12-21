import { Logger } from '@nestjs/common';
import type { EvaluatedLog } from '../domain/evaluated-log';

/** Rows kept per process: about 1.5 to 2 KB each with their calculated columns, so 250 MB at most (container: 2 GiB). */
export const LOG_CACHE_MAX_ROWS = 120_000;
/** A safety net only: the stamp already changes with every write. */
const MAX_AGE_MS = 10 * 60_000;
/** M1: the warning that one request needs more rows than the cache keeps, at most this often per process. */
export const OVERFLOW_WARNING_EVERY_MS = 60 * 60_000;

/** How the overflow is reported: a warning line in the log by default. */
export type OverflowWarning = (rows: number, maxRows: number) => void;

const logger = new Logger('LogCache');
/** One JSON line with the numbers as fields (`msg` is the message, see PinoNestLogger). */
const warnInLog: OverflowWarning = (rows, maxRows) =>
  logger.warn({
    msg: `One request needed ${rows} rows, more than the log cache keeps (${maxRows}): its logs push each other out and are evaluated again`,
    rows,
    cacheMaxRows: maxRows,
  });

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
  private warnedAt: number | null = null;

  constructor(
    private readonly maxRows: number = LOG_CACHE_MAX_ROWS,
    private readonly warn: OverflowWarning = warnInLog,
  ) {}

  /**
   * The logs one request needed (from the cache or evaluated). More rows than the cache keeps means the portfolio has
   * outgrown it: operations is told, once an hour at most. Nothing else changes.
   */
  noteRequest(logs: readonly EvaluatedLog[], now: number): void {
    let rows = 0;
    for (const log of logs) rows += weightOf(log);
    if (rows <= this.maxRows) return;
    if (this.warnedAt !== null && now - this.warnedAt < OVERFLOW_WARNING_EVERY_MS) return;
    this.warnedAt = now;
    this.warn(rows, this.maxRows);
  }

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
