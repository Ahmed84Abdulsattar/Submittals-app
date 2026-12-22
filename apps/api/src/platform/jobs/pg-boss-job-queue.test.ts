import { beforeEach, describe, expect, it, vi } from 'vitest';
import { actorContext } from '../actor-context';
import { defineJob } from './job';
import { JobCatalog } from './job-catalog';
import { jobDoneFields, jobFailureFields, type JobFailure, type JobRun } from './job-failure';
import { PgBossJobQueue, type QueueNotice } from './infrastructure/pg-boss-job-queue';
import { JobsLifecycle } from './jobs.module';

type Work = (jobs: { id: string; data: object; retryCount: number }[]) => Promise<void>;
const workers = vi.hoisted(() => new Map<string, unknown>());
const wip = vi.hoisted(() => ({ list: [] as { lastFetchedOn: number | null }[] }));
/** What the fake pg-boss has stored, and the changes the queue asked it for. */
const stored = vi.hoisted(() => ({
  queue: {} as object | null,
  schedules: [] as { name: string; key: string }[],
  calls: [] as unknown[][],
}));

vi.mock('pg-boss', () => ({
  PgBoss: class {
    on = vi.fn();
    start = vi.fn(() => Promise.resolve());
    getQueue = vi.fn(() => Promise.resolve(stored.queue));
    createQueue = vi.fn((...args: unknown[]) => Promise.resolve(void stored.calls.push(['createQueue', ...args])));
    updateQueue = vi.fn((...args: unknown[]) => Promise.resolve(void stored.calls.push(['updateQueue', ...args])));
    schedule = vi.fn((name: string) => Promise.resolve(void stored.calls.push(['schedule', name])));
    getSchedules = vi.fn(() => Promise.resolve(stored.schedules));
    unschedule = vi.fn((...args: unknown[]) => Promise.resolve(void stored.calls.push(['unschedule', ...args])));
    send = vi.fn(() => Promise.resolve('job-1'));
    work = vi.fn((name: string, handler: unknown) => Promise.resolve(void workers.set(name, handler)));
    getWipData = vi.fn(() => wip.list);
  },
}));

const SyncFile = defineJob<{ readonly ref: string }>('importing.sync-file');
const Poll = defineJob<Record<string, never>>('integrations/sharepoint.poll', { concurrency: 'one-waiting-one-active' });

async function startWorker(handler: () => Promise<void>, role: 'api' | 'worker' = 'worker') {
  const failures: JobFailure[] = [];
  const runs: JobRun[] = [];
  const notices: QueueNotice[] = [];
  const queue = new PgBossJobQueue(
    {
      connectionString: 'postgres://x', schema: 'pgboss', role, timeZone: 'UTC', migrate: false, onError: vi.fn(),
      onJobFailed: (f) => failures.push(f), onJobDone: (r) => runs.push(r), onNotice: (n) => notices.push(n),
    },
    new JobCatalog(),
  );
  queue.handle(SyncFile, handler);
  queue.schedule(Poll, '*/5 * * * *', {});
  await queue.start();
  return { failures, runs, notices, queue, work: workers.get(SyncFile.name) as Work };
}

beforeEach(() => {
  stored.queue = {};
  stored.schedules = [];
  stored.calls = [];
});

describe('PgBossJobQueue: a failing handler', () => {
  beforeEach(() => workers.clear());

  it('reports the job, its id and the attempt, and still fails the job so that it is retried', async () => {
    const error = new Error('client secret expired');
    const { failures, work } = await startWorker(() => Promise.reject(error));
    await expect(work([{ id: 'j1', data: { ref: 'sp:1' }, retryCount: 2 }])).rejects.toBe(error);
    expect(failures).toEqual([{ job: 'importing.sync-file', jobId: 'j1', retryCount: 2, ms: expect.any(Number), error }]);
  });

  it('logs the job, the attempt, and the cause a stack leaves out', () => {
    const error = new TypeError('fetch failed', { cause: new Error('connect ECONNREFUSED') });
    expect(jobFailureFields({ job: 'integrations/sharepoint.poll', jobId: 'j1', retryCount: 0, ms: 12, error })).toEqual({
      msg: 'Job integrations/sharepoint.poll failed: fetch failed', job: 'integrations/sharepoint.poll', jobId: 'j1', retryCount: 0,
      ms: 12, outcome: 'failed', stack: error.stack, cause: 'connect ECONNREFUSED',
    });
    expect(jobFailureFields({ job: 'a.b', jobId: 'j1', retryCount: 0, ms: 0, error: 'no' })).not.toHaveProperty('cause');
  });

  it('reports no failure for a job that worked, which runs as the system with its job id in the context', async () => {
    let seen: unknown = null;
    const { failures, work } = await startWorker(() => {
      seen = { kind: actorContext.current().kind, trace: actorContext.trace() };
      return Promise.resolve();
    });
    await work([{ id: 'j1', data: { ref: 'sp:1' }, retryCount: 0 }]);
    expect(seen).toEqual({ kind: 'system', trace: { job: 'importing.sync-file', jobId: 'j1' } });
    expect(failures).toEqual([]);
  });
});

describe('PgBossJobQueue: one log line per job attempt', () => {
  it('reports a completed attempt with its name, id and duration', async () => {
    const { runs, work } = await startWorker(() => Promise.resolve());
    await work([{ id: 'j7', data: { ref: 'sp:1' }, retryCount: 1 }]);
    expect(runs).toEqual([{ job: 'importing.sync-file', jobId: 'j7', retryCount: 1, ms: expect.any(Number) }]);
    expect(jobDoneFields({ job: 'a.b', jobId: 'j7', retryCount: 1, ms: 40 })).toEqual({
      msg: 'Job a.b completed', job: 'a.b', jobId: 'j7', retryCount: 1, ms: 40, outcome: 'completed',
    });
  });

  it('a failed attempt has the failure line only', async () => {
    const { runs, failures, work } = await startWorker(() => Promise.reject(new Error('no')));
    await expect(work([{ id: 'j8', data: { ref: 'sp:1' }, retryCount: 0 }])).rejects.toThrow('no');
    expect(runs).toEqual([]);
    expect(failures).toHaveLength(1);
  });
});

describe('PgBossJobQueue: the worker reconciles what pg-boss has stored (ADR-0014)', () => {
  it('removes a stored schedule no module declares any more, and keeps the declared one', async () => {
    stored.schedules = [{ name: 'reporting.overdue-reminders', key: '' }, { name: Poll.name, key: '' }];
    const { notices } = await startWorker(() => Promise.resolve());
    expect(stored.calls.filter(([call]) => call === 'unschedule')).toEqual([['unschedule', 'reporting.overdue-reminders', '']]);
    expect(stored.calls).toContainEqual(['schedule', Poll.name]);
    expect(notices.map((n) => n.job)).toContain('reporting.overdue-reminders');
  });

  it('updates the retry and expiry options of an existing queue that differ from the definition', async () => {
    stored.queue = { policy: 'standard', retryLimit: 5, retryDelay: 30, retryBackoff: true, expireInSeconds: 900 };
    await startWorker(() => Promise.resolve());
    expect(stored.calls).toContainEqual(['updateQueue', SyncFile.name, { retryLimit: 2 }]);
  });

  it('warns about a changed policy, which pg-boss cannot change in place', async () => {
    stored.queue = { policy: 'standard', retryLimit: 2, retryDelay: 30, retryBackoff: true, expireInSeconds: 900 };
    const { notices } = await startWorker(() => Promise.resolve());
    expect(notices).toContainEqual(expect.objectContaining({ level: 'warn', job: Poll.name }));
    expect(stored.calls.filter(([call]) => call === 'updateQueue')).toEqual([]);
  });

  it('creates a missing queue with the definition options', async () => {
    stored.queue = null;
    await startWorker(() => Promise.resolve());
    expect(stored.calls).toContainEqual([
      'createQueue', SyncFile.name, { policy: 'standard', retryLimit: 2, retryDelay: 30, retryBackoff: true, expireInSeconds: 900 },
    ]);
  });

  it('the api neither removes schedules nor changes queues', async () => {
    stored.schedules = [{ name: 'reporting.overdue-reminders', key: '' }];
    stored.queue = { policy: 'standard', retryLimit: 5, retryDelay: 30, retryBackoff: true, expireInSeconds: 900 };
    const { queue } = await startWorker(() => Promise.resolve(), 'api');
    await queue.send(SyncFile, { ref: 'sp:1' });
    expect(stored.calls).toEqual([]);
  });
});

describe('PgBossJobQueue: the liveness signal of the worker', () => {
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
