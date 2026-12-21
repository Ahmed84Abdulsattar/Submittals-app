import { beforeEach, describe, expect, it, vi } from 'vitest';
import { actorContext } from '../actor-context';
import { defineJob } from './job';
import { JobCatalog } from './job-catalog';
import { jobFailureFields, type JobFailure } from './job-failure';
import { PgBossJobQueue } from './infrastructure/pg-boss-job-queue';
import { JobsLifecycle } from './jobs.module';

type Work = (jobs: { id: string; data: object; retryCount: number }[]) => Promise<void>;
const workers = vi.hoisted(() => new Map<string, unknown>());
const wip = vi.hoisted(() => ({ list: [] as { lastFetchedOn: number | null }[] }));

vi.mock('pg-boss', () => ({
  PgBoss: class {
    on = vi.fn();
    start = vi.fn(() => Promise.resolve());
    getQueue = vi.fn(() => Promise.resolve({}));
    work = vi.fn((name: string, handler: unknown) => Promise.resolve(void workers.set(name, handler)));
    getWipData = vi.fn(() => wip.list);
  },
}));

const SyncFile = defineJob<{ readonly ref: string }>('importing.sync-file');

async function startWorker(handler: () => Promise<void>) {
  const failures: JobFailure[] = [];
  const queue = new PgBossJobQueue(
    { connectionString: 'postgres://x', schema: 'pgboss', role: 'worker', timeZone: 'UTC', migrate: false, onError: vi.fn(), onJobFailed: (f) => failures.push(f) },
    new JobCatalog(),
  );
  queue.handle(SyncFile, handler);
  await queue.start();
  return { failures, queue, work: workers.get(SyncFile.name) as Work };
}

describe('PgBossJobQueue: a failing handler', () => {
  beforeEach(() => workers.clear());

  it('reports the job, its id and the attempt, and still fails the job so that it is retried', async () => {
    const error = new Error('client secret expired');
    const { failures, work } = await startWorker(() => Promise.reject(error));
    await expect(work([{ id: 'j1', data: { ref: 'sp:1' }, retryCount: 2 }])).rejects.toBe(error);
    expect(failures).toEqual([{ job: 'importing.sync-file', jobId: 'j1', retryCount: 2, error }]);
  });

  it('logs the job, the attempt, and the cause a stack leaves out', () => {
    const error = new TypeError('fetch failed', { cause: new Error('connect ECONNREFUSED') });
    expect(jobFailureFields({ job: 'integrations/sharepoint.poll', jobId: 'j1', retryCount: 0, error })).toEqual({
      msg: 'Job integrations/sharepoint.poll failed: fetch failed', job: 'integrations/sharepoint.poll', jobId: 'j1', retryCount: 0,
      stack: error.stack, cause: 'connect ECONNREFUSED',
    });
    expect(jobFailureFields({ job: 'a.b', jobId: 'j1', retryCount: 0, error: 'no' })).not.toHaveProperty('cause');
  });

  it('reports nothing for a job that worked, which runs as the system', async () => {
    let kind = '';
    const { failures, work } = await startWorker(() => {
      kind = actorContext.current().kind;
      return Promise.resolve();
    });
    await work([{ id: 'j1', data: { ref: 'sp:1' }, retryCount: 0 }]);
    expect(kind).toBe('system');
    expect(failures).toEqual([]);
  });
});

describe('PgBossJobQueue: the liveness signal of the worker (M3)', () => {
  it("is pg-boss's newest answered fetch of any consuming worker; null before the first", async () => {
    const { queue } = await startWorker(() => Promise.resolve());
    wip.list = [];
    expect(queue.lastFetchAt()).toBeNull();
    wip.list = [{ lastFetchedOn: null }, { lastFetchedOn: 1_000 }, { lastFetchedOn: 3_000 }];
    expect(queue.lastFetchAt()).toBe(3_000);
    expect(new JobsLifecycle(queue).lastFetchAt()).toBe(3_000);
  });

  it('a queue without that record (in memory) has none', () => {
    expect(new JobsLifecycle({}).lastFetchAt()).toBeNull();
  });
});
