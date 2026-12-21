import { writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { QueueActivity } from './platform/jobs';

/** Read by the worker's health check in docker-compose.prod.yml: the same name there. */
export const HEARTBEAT_FILE = join(tmpdir(), 'worker-alive');
const BEAT_MS = 30_000;
/**
 * A worker whose job queue got no answer from the database for this long is stuck (its connection is gone for good):
 * it stops beating and leaves. The queue polls every 2 to 30 seconds while idle, so this is many missed polls.
 */
export const STALL_LIMIT_MS = 15 * 60_000;

export interface HeartbeatOptions {
  /** The job queue's own record of its last answered fetch. */
  readonly queue: QueueActivity;
  /** Called once when the queue has stalled; the beat has stopped by then. The worker logs it and exits. */
  readonly onStall: (stalledForMs: number) => void;
  /**
   * Told once when the file cannot be written (with the reason), and once when writing works again; not on every beat
   * in between. The health check still sees the missing beat; this says why.
   */
  readonly onWriteFailure?: (error: unknown) => void;
  readonly onWriteRestored?: () => void;
  readonly file?: string;
  readonly now?: () => number;
}

/**
 * The worker opens no port, so its health check looks at the age of a file. The file is written only while the job
 * queue really talks to the database: a plain timer would go on beating in a worker whose queue stopped fetching, and
 * Docker would never act on it. After `STALL_LIMIT_MS` without a fetch (counted from the start at first) `onStall` is
 * called, so the process can exit and its restart policy start a new one. A failed write never stops the worker: the
 * health check sees the missing beat, and `onWriteFailure` / `onWriteRestored` say why (once each). Returns how to stop.
 */
export function startHeartbeat(options: HeartbeatOptions): () => void {
  const { queue, onStall, file = HEARTBEAT_FILE, now = Date.now } = options;
  const startedAt = now();
  const write = beatWriter(file, options);
  const stopBeating = { timer: undefined as NodeJS.Timeout | undefined };
  const stop = (): void => clearInterval(stopBeating.timer);
  const beat = (): void => {
    const at = now();
    const stalledForMs = at - Math.max(startedAt, queue.lastFetchAt() ?? startedAt);
    if (stalledForMs >= STALL_LIMIT_MS) {
      stop();
      onStall(stalledForMs);
      return;
    }
    write(at);
  };
  beat();
  stopBeating.timer = setInterval(beat, BEAT_MS);
  // Never the reason that a stopping worker stays alive.
  stopBeating.timer.unref();
  return stop;
}

/** Writes one beat; reports the first failure of a run of failures and the first success after it. */
function beatWriter(file: string, { onWriteFailure, onWriteRestored }: HeartbeatOptions): (at: number) => void {
  let failing = false;
  return (at) => {
    try {
      writeFileSync(file, new Date(at).toISOString());
    } catch (error) {
      if (!failing) onWriteFailure?.(error);
      failing = true;
      return;
    }
    if (failing) onWriteRestored?.();
    failing = false;
  };
}
