import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { HEARTBEAT_FILE, startHeartbeat } from './worker-heartbeat';

describe('worker heartbeat', () => {
  let folder = '';
  beforeEach(() => {
    folder = mkdtempSync(join(tmpdir(), 'beat-'));
    vi.useFakeTimers({ now: new Date('2026-12-17T08:00:00Z') });
  });
  afterEach(() => {
    vi.useRealTimers();
    rmSync(folder, { recursive: true, force: true });
  });

  it('writes the file at once, again and again, until it is stopped', () => {
    const file = join(folder, 'alive');
    const stop = startHeartbeat(file);
    expect(readFileSync(file, 'utf8')).toBe('2026-12-17T08:00:00.000Z');
    vi.advanceTimersByTime(60_000);
    expect(readFileSync(file, 'utf8')).toBe('2026-12-17T08:01:00.000Z');
    stop();
    vi.advanceTimersByTime(60_000);
    expect(readFileSync(file, 'utf8')).toBe('2026-12-17T08:01:00.000Z');
  });

  it('does not stop the worker when the file cannot be written', () => {
    expect(() => startHeartbeat(join(folder, 'missing', 'alive'))()).not.toThrow();
  });

  it('uses the file the production compose health check looks at', () => {
    const compose = readFileSync(join(import.meta.dirname, '../../../docker-compose.prod.yml'), 'utf8');
    expect(compose).toContain(`/tmp/${basename(HEARTBEAT_FILE)}`);
  });
});
