import { writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

/** Read by the worker's health check in docker-compose.prod.yml: the same name there. */
export const HEARTBEAT_FILE = join(tmpdir(), 'worker-alive');
const BEAT_MS = 30_000;

/**
 * The worker opens no port, so its health check looks at the age of a file. A process that hangs stops writing it; one
 * that cannot write it looks the same, which is why a failed write is not reported apart. Returns how to stop.
 */
export function startHeartbeat(file: string = HEARTBEAT_FILE): () => void {
  const beat = (): void => {
    try {
      writeFileSync(file, new Date().toISOString());
    } catch {
      // The health check reports the missing beat.
    }
  };
  beat();
  const timer = setInterval(beat, BEAT_MS);
  // Never the reason that a stopping worker stays alive.
  timer.unref();
  return () => clearInterval(timer);
}
