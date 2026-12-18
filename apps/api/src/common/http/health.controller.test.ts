import { Logger } from '@nestjs/common';
import { HealthResponseSchema } from '@innovo/contracts';
import type { Response } from 'express';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { HealthProbe } from '../auth/ports';
import { HealthController, Readiness } from './health.controller';
import { OptionalParts } from './health-checks';

const up = (): Promise<void> => Promise.resolve();
const down = (): Promise<void> => Promise.reject(new Error('connect ECONNREFUSED 10.0.0.4'));

async function ready(probes: readonly HealthProbe[]) {
  const response = { status: vi.fn().mockReturnThis(), type: vi.fn().mockReturnThis() };
  const body = await new HealthController(new Readiness(), probes).ready(response as unknown as Response);
  return { status: (response.status.mock.calls[0]?.[0] as number | undefined) ?? 200, body };
}

describe('GET /api/ready', () => {
  let error: ReturnType<typeof vi.spyOn>;
  beforeEach(() => {
    error = vi.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
    vi.spyOn(Logger.prototype, 'log').mockImplementation(() => undefined);
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('stays ready without the storage, names it and logs it, without its error text', async () => {
    const { status, body } = await ready([{ name: 'database', ping: up }, { name: 'storage', required: false, ping: down }]);
    expect(status).toBe(200);
    expect(HealthResponseSchema.parse(body)).toEqual({ status: 'ok', degraded: ['storage'] });
    expect(error).toHaveBeenCalledWith('Degraded, the app still works: storage');
  });

  it('answers as before when every part is up, and is not ready without the database', async () => {
    expect(await ready([{ name: 'database', ping: up }, { name: 'storage', required: false, ping: up }])).toEqual({ status: 200, body: { status: 'ok' } });
    const { status, body } = await ready([{ name: 'database', ping: down }, { name: 'storage', required: false, ping: down }]);
    expect(status).toBe(503);
    expect(body).toMatchObject({ detail: 'Not ready: database.' });
  });

  it('does not wait for a part that hangs: the answer comes at once and names it once its check has timed out', async () => {
    vi.useFakeTimers();
    const parts = new OptionalParts([{ name: 'storage', ping: () => new Promise<void>(() => undefined) }]);
    const first = parts.degraded();
    await vi.advanceTimersByTimeAsync(500);
    expect(await first).toEqual([]);
    await vi.advanceTimersByTimeAsync(5_000);
    const second = parts.degraded();
    await vi.advanceTimersByTimeAsync(500);
    expect(await second).toEqual(['storage']);
  });

  it('logs a part that stays down again after an hour, not at every probe', async () => {
    let now = 0;
    const parts = new OptionalParts([{ name: 'storage', ping: down }], () => now);
    await parts.degraded();
    await parts.degraded();
    expect(error).toHaveBeenCalledTimes(1);
    now = 3_600_000;
    await parts.degraded();
    expect(error).toHaveBeenCalledTimes(2);
  });
});
