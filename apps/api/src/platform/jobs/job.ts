import type { JsonObject } from '../json';

/**
 * How many jobs of one queue may run at once (ADR-0014). With a `key` on send, the limit applies per key,
 * e.g. one sync at a time per source file: `send(SyncFile, data, { key: sourceFileId })`.
 * The limit is across workers. Inside one worker process each queue runs its jobs one at a time, whatever the policy:
 * `parallel` lets several workers take jobs of the queue at once, it does not run them side by side in one worker
 * (e.g. 300 register-index jobs on one worker run one after the other).
 * - `parallel`: no limit.
 * - `one-active`: one running at a time, any number waiting.
 * - `one-waiting-one-active`: like `one-active`, and a second send while one is waiting is dropped (pollers).
 */
export type JobConcurrency = 'parallel' | 'one-active' | 'one-waiting-one-active';

export interface JobOptions {
  readonly concurrency: JobConcurrency;
  /** Retries after the first failure. Default 2. */
  readonly retryLimit: number;
  /** Seconds between retries (doubles each time). Default 30. */
  readonly retryDelaySeconds: number;
  /** A running job is failed (then retried) after this many seconds. Default 900. */
  readonly expireInSeconds: number;
}

export interface JobDefinition<TData extends JsonObject> {
  /** Queue name `<module>.<kebab-name>`, e.g. `importing.sync-file`. */
  readonly name: string;
  readonly options: JobOptions;
  /** Phantom marker, never set at runtime. */
  readonly __data?: TData;
}

const DEFAULTS: JobOptions = {
  concurrency: 'parallel',
  retryLimit: 2,
  retryDelaySeconds: 30,
  expireInSeconds: 900,
};

/** `export const SyncFile = defineJob<SyncFileData>('importing.sync-file', { concurrency: 'one-active' });` */
export const defineJob = <TData extends JsonObject>(
  name: string,
  options: Partial<JobOptions> = {},
): JobDefinition<TData> => {
  if (!/^[a-z][a-z-]*(\/[a-z][a-z-]*)?\.[a-z][a-z0-9-]*$/.test(name)) {
    throw new TypeError(`Job name "${name}" must be "<module>.<kebab-name>", e.g. importing.sync-file`);
  }
  return Object.freeze({ name, options: Object.freeze({ ...DEFAULTS, ...options }) });
};

export interface SendJobOptions {
  /** Concurrency key (see JobConcurrency), e.g. the source file id. */
  readonly key?: string;
  readonly startAfterSeconds?: number;
}

export interface JobContext {
  readonly jobId: string;
  /** 0 on the first attempt. */
  readonly retryCount: number;
}

export type JobHandler<TData extends JsonObject> = (data: TData, context: JobContext) => Promise<void>;

/** Port used by use cases and event handlers to enqueue durable work (api and worker). */
export interface JobQueue {
  /** Returns the job id, or null when the concurrency policy dropped a duplicate. */
  send<TData extends JsonObject>(
    job: JobDefinition<TData>,
    data: TData,
    options?: SendJobOptions,
  ): Promise<string | null>;
}

/**
 * Port used by module wiring (`onModuleInit`) to declare handlers and recurring schedules. Both processes collect
 * them; only the worker process (worker.ts) consumes jobs and applies schedules. At start the worker also removes stored
 * schedules nobody declares any more and brings stored queue options in line with the definitions.
 */
export interface JobRegistry {
  handle<TData extends JsonObject>(job: JobDefinition<TData>, handler: JobHandler<TData>): void;
  /** Recurring job; `cron` in the business time zone, e.g. every 5 minutes: star-slash-5 then four stars. */
  schedule<TData extends JsonObject>(job: JobDefinition<TData>, cron: string, data: TData): void;
}

/**
 * What the worker's liveness check reads (worker-heartbeat.ts): when this process's queue last asked the database for
 * jobs and got an answer (ms since the epoch), whether there was a job or not. Null: not yet, or nothing consumes.
 */
export interface QueueActivity {
  lastFetchAt(): number | null;
}

export const JOB_QUEUE = Symbol('JOB_QUEUE');
export const JOB_REGISTRY = Symbol('JOB_REGISTRY');

/** Which process runs: `api` only enqueues; `worker` also consumes and schedules. */
export type ProcessRole = 'api' | 'worker';
