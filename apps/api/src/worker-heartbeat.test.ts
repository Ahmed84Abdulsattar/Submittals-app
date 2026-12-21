import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { HEARTBEAT_FILE, STALL_LIMIT_MS, startHeartbeat } from './worker-heartbeat';

const MINUTE = 60_000;

/** A job queue whose last answered fetch the test sets by hand. */
function queueFetchedAt(at: number | null) {
  const queue = { last: at, lastFetchAt: () => queue.last };
  return queue;
}

describe('worker heartbeat', () => {
  let folder = '';
  let file = '';
  beforeEach(() => {
    folder = mkdtempSync(join(tmpdir(), 'beat-'));
    file = join(folder, 'alive');
    vi.useFakeTimers({ now: new Date('2026-12-17T08:00:00Z') });
  });
  afterEach(() => {
    vi.useRealTimers();
    rmSync(folder, { recursive: true, force: true });
  });

  it('writes the file at once, and again while the job queue keeps fetching, until it is stopped', () => {
    const queue = queueFetchedAt(Date.now());
    const onStall = vi.fn();
    const stop = startHeartbeat({ queue, onStall, file });
    expect(readFileSync(file, 'utf8')).toBe('2026-12-17T08:00:00.000Z');
    for (let minute = 1; minute <= 30; minute += 1) {
      vi.advanceTimersByTime(MINUTE);
      queue.last = Date.now();
    }
    expect(readFileSync(file, 'utf8')).toBe('2026-12-17T08:30:00.000Z');
    stop();
    vi.advanceTimersByTime(MINUTE);
    expect(readFileSync(file, 'utf8')).toBe('2026-12-17T08:30:00.000Z');
    expect(onStall).not.toHaveBeenCalled();
  });

  it('a queue that stopped fetching: beats on for 15 minutes, then stops beating and reports the stall once', () => {
    const queue = queueFetchedAt(Date.now());
    const onStall = vi.fn();
    startHeartbeat({ queue, onStall, file });
    vi.advanceTimersByTime(STALL_LIMIT_MS - 30_000);
    expect(readFileSync(file, 'utf8')).toBe('2026-12-17T08:14:30.000Z');
    expect(onStall).not.toHaveBeenCalled();
    vi.advanceTimersByTime(30_000);
    expect(onStall).toHaveBeenCalledExactlyOnceWith(STALL_LIMIT_MS);
    expect(readFileSync(file, 'utf8')).toBe('2026-12-17T08:14:30.000Z');
    vi.advanceTimersByTime(60 * MINUTE);
    expect(onStall).toHaveBeenCalledTimes(1);
  });

  it('counts from the start while the queue has not fetched yet', () => {
    const onStall = vi.fn();
    startHeartbeat({ queue: queueFetchedAt(null), onStall, file });
    vi.advanceTimersByTime(STALL_LIMIT_MS - 30_000);
    expect(onStall).not.toHaveBeenCalled();
    vi.advanceTimersByTime(30_000);
    expect(onStall).toHaveBeenCalledOnce();
  });

  it('a fetch from before the start does not count against a new process', () => {
    const onStall = vi.fn();
    startHeartbeat({ queue: queueFetchedAt(Date.now() - 60 * MINUTE), onStall, file });
    expect(existsSync(file)).toBe(true);
    vi.advanceTimersByTime(STALL_LIMIT_MS - 30_000);
    expect(onStall).not.toHaveBeenCalled();
  });

  it('the limit is 15 minutes', () => {
    expect(STALL_LIMIT_MS).toBe(15 * MINUTE);
  });

  it('does not stop the worker when the file cannot be written', () => {
    expect(() => startHeartbeat({ queue: queueFetchedAt(null), onStall: vi.fn(), file: join(folder, 'missing', 'alive') })()).not.toThrow();
  });

  it('says once why the file cannot be written, and once when it can be written again', () => {
    const blocked = join(folder, 'missing', 'alive');
    const onWriteFailure = vi.fn();
    const onWriteRestored = vi.fn();
    const queue = queueFetchedAt(Date.now());
    startHeartbeat({ queue, onStall: vi.fn(), onWriteFailure, onWriteRestored, file: blocked });
    for (let beat = 0; beat < 4; beat += 1) {
      vi.advanceTimersByTime(30_000);
      queue.last = Date.now();
    }
    expect(onWriteFailure).toHaveBeenCalledOnce();
    expect(onWriteFailure.mock.calls[0]?.[0]).toMatchObject({ code: 'ENOENT' });
    expect(onWriteRestored).not.toHaveBeenCalled();
    mkdirSync(join(folder, 'missing'));
    vi.advanceTimersByTime(30_000);
    vi.advanceTimersByTime(30_000);
    expect(onWriteRestored).toHaveBeenCalledOnce();
    expect(existsSync(blocked)).toBe(true);
    expect(onWriteFailure).toHaveBeenCalledOnce();
  });

  it('uses the file the production compose health check looks at', () => {
    const compose = readFileSync(join(import.meta.dirname, '../../../docker-compose.prod.yml'), 'utf8');
    expect(compose).toContain(`/tmp/${basename(HEARTBEAT_FILE)}`);
  });
});
