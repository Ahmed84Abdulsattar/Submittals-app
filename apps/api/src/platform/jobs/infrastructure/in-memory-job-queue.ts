import { randomUUID } from 'node:crypto';
import type { JsonObject } from '../../json';
import type { JobCatalog } from '../job-catalog';
import type {
  JobDefinition,
  JobHandler,
  JobQueue,
  JobRegistry,
  SendJobOptions,
} from '../job';

export interface QueuedJob {
  readonly id: string;
  readonly name: string;
  readonly data: JsonObject;
  readonly key: string | undefined;
}

/**
 * Test double of the job queue (no database). Jobs wait in `pending` until `drain()` runs them through the
 * registered handlers, so a test can assert what was enqueued and then run it. Concurrency policies are not
 * emulated, except that `one-waiting-one-active` drops a second pending job with the same key.
 */
export class InMemoryJobQueue implements JobQueue, JobRegistry {
  readonly pending: QueuedJob[] = [];

  constructor(private readonly catalog: JobCatalog) {}

  handle<TData extends JsonObject>(job: JobDefinition<TData>, handler: JobHandler<TData>): void {
    this.catalog.addHandler(job, handler);
  }

  schedule<TData extends JsonObject>(job: JobDefinition<TData>, cron: string, data: TData): void {
    this.catalog.addSchedule(job, cron, data);
  }

  async send<TData extends JsonObject>(
    job: JobDefinition<TData>,
    data: TData,
    options: SendJobOptions = {},
  ): Promise<string | null> {
    const duplicate = this.pending.some((p) => p.name === job.name && p.key === options.key);
    if (job.options.concurrency === 'one-waiting-one-active' && duplicate) return null;
    const queued: QueuedJob = { id: randomUUID(), name: job.name, data: structuredClone(data), key: options.key };
    this.pending.push(queued);
    return queued.id;
  }

  /** Runs pending jobs (and jobs they enqueue) in order; returns how many ran. Throws if a job has no handler. */
  async drain(): Promise<number> {
    let ran = 0;
    for (let next = this.pending.shift(); next !== undefined; next = this.pending.shift()) {
      const registered = this.catalog.handlerFor(next.name);
      if (registered === undefined) throw new TypeError(`No handler for job "${next.name}"`);
      await registered.handler(next.data, { jobId: next.id, retryCount: 0 });
      ran += 1;
    }
    return ran;
  }
}
