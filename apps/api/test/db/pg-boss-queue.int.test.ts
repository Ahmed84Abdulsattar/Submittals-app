import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { JobCatalog } from '../../src/platform/jobs/job-catalog';
import type { JobFailure, JobRun } from '../../src/platform/jobs/job-failure';
import { defineJob, type JobHandler } from '../../src/platform/jobs/job';
import { PgBossJobQueue } from '../../src/platform/jobs/infrastructure/pg-boss-job-queue';
import type { JsonObject } from '../../src/platform/json';
import { withClient } from '../support/pg-client';
import { startTestDatabase, type TestDatabase } from './test-database';

/**
 * The real job queue (pg-boss, ADR-0014) on PostgreSQL: the unit tests mock pg-boss and the integration apps use the
 * in-memory queue, so only this file sends, consumes, deduplicates, retries and schedules through the database.
 */
const TIME_ZONE = 'Asia/Dubai';

async function until(check: () => boolean, what: string, timeoutMs = 30_000): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (!check()) {
    if (Date.now() > deadline) throw new TypeError(`still waiting for ${what} after ${timeoutMs} ms`);
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
}

describe('pg-boss job queue (PostgreSQL)', () => {
  let db: TestDatabase;
  const started: PgBossJobQueue[] = [];
  const failures: JobFailure[] = [];
  const done: JobRun[] = [];

  const queue = (role: 'api' | 'worker', schema: string, declare?: (q: PgBossJobQueue) => void) => {
    const q = new PgBossJobQueue(
      {
        connectionString: db.ownerUrl,
        schema,
        role,
        timeZone: TIME_ZONE,
        onError: () => undefined,
        onJobFailed: (failure) => failures.push(failure),
        onJobDone: (run) => done.push(run),
        migrate: true,
      },
      new JobCatalog(),
    );
    declare?.(q);
    started.push(q);
    return q;
  };

  beforeAll(async () => {
    db = await startTestDatabase();
  });
  afterEach(async () => {
    for (const q of started.splice(0)) await q.stop();
    failures.length = 0;
    done.length = 0;
  });
  afterAll(async () => {
    await db?.stop();
  });

  it('delivers a sent job to its handler with the data', async () => {
    const Ping = defineJob<{ n: number }>('tests.ping');
    const seen: JsonObject[] = [];
    const handler: JobHandler<{ n: number }> = async (data) => void seen.push(data);
    const worker = queue('worker', 'jobs_send', (q) => q.handle(Ping, handler));
    await worker.start();
    expect(await worker.send(Ping, { n: 7 })).toEqual(expect.any(String));
    await until(() => seen.length === 1, 'the handler');
    expect(seen).toEqual([{ n: 7 }]);
    expect(done.map((r) => [r.job, r.retryCount])).toEqual([['tests.ping', 0]]);
  });

  it('keeps one waiting job per key: the same key twice is one job, another key is its own', async () => {
    const Poll = defineJob<{ file: string }>('tests.poll', { concurrency: 'one-waiting-one-active' });
    const api = queue('api', 'jobs_dedupe');
    await api.start();
    const first = await api.send(Poll, { file: 'a' }, { key: 'file-a' });
    expect(first).toEqual(expect.any(String));
    expect(await api.send(Poll, { file: 'a' }, { key: 'file-a' })).toBeNull();
    expect(await api.send(Poll, { file: 'b' }, { key: 'file-b' })).toEqual(expect.any(String));
    const rows = await withClient(db.ownerUrl, (c) => c.query(`SELECT singleton_key FROM jobs_dedupe.job WHERE name = 'tests.poll'`));
    expect(rows.rows.map((r: { singleton_key: string }) => r.singleton_key).sort()).toEqual(['file-a', 'file-b']);
  });

  it('reports a throwing handler and retries the job, which then succeeds', async () => {
    const Flaky = defineJob<Record<string, never>>('tests.flaky', { retryLimit: 1, retryDelaySeconds: 1 });
    const attempts: number[] = [];
    const handler: JobHandler<Record<string, never>> = async (_data, { retryCount }) => {
      attempts.push(retryCount);
      if (retryCount === 0) throw new TypeError('first attempt fails');
    };
    const worker = queue('worker', 'jobs_retry', (q) => q.handle(Flaky, handler));
    await worker.start();
    await worker.send(Flaky, {});
    await until(() => done.length === 1, 'the retried attempt', 60_000);
    expect(attempts).toEqual([0, 1]);
    expect(failures.map((f) => [f.job, f.retryCount, String(f.error)])).toEqual([['tests.flaky', 0, 'TypeError: first attempt fails']]);
    expect(done.map((r) => r.retryCount)).toEqual([1]);
  });

  it('stores each declared schedule with its cron in the business time zone, and removes undeclared ones', async () => {
    const MonthEnd = defineJob<Record<string, never>>('tests.month-end', { concurrency: 'one-waiting-one-active' });
    const Old = defineJob<Record<string, never>>('tests.old-sweep');
    const noop: JobHandler<Record<string, never>> = async () => undefined;
    const first = queue('worker', 'jobs_schedule', (q) => {
      q.handle(MonthEnd, noop);
      q.handle(Old, noop);
      q.schedule(MonthEnd, '20 */6 * * *', {});
      q.schedule(Old, '0 3 * * *', {});
    });
    await first.start();
    await first.stop();
    started.splice(0);
    // The next release no longer declares the old sweep: its stored schedule must go.
    const next = queue('worker', 'jobs_schedule', (q) => {
      q.handle(MonthEnd, noop);
      q.schedule(MonthEnd, '20 */6 * * *', {});
    });
    await next.start();
    const rows = await withClient(db.ownerUrl, (c) => c.query(`SELECT name, cron, timezone FROM jobs_schedule.schedule ORDER BY name`));
    expect(rows.rows).toEqual([{ name: 'tests.month-end', cron: '20 */6 * * *', timezone: TIME_ZONE }]);
  });
});
