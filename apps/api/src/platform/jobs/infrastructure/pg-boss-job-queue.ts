import { PgBoss, type Job, type QueuePolicy } from 'pg-boss';
import type { JsonObject } from '../../json';
import type { JobCatalog, RegisteredHandler } from '../job-catalog';
import type { JobFailure } from '../job-failure';
import type {
  JobConcurrency,
  JobDefinition,
  JobHandler,
  JobQueue,
  JobRegistry,
  ProcessRole,
  QueueActivity,
  SendJobOptions,
} from '../job';

const POLICY: Record<JobConcurrency, QueuePolicy> = {
  parallel: 'standard',
  'one-active': 'singleton',
  'one-waiting-one-active': 'stately',
};

export interface PgBossSettings {
  readonly connectionString: string;
  readonly schema: string;
  readonly role: ProcessRole;
  readonly timeZone: string;
  readonly onError: (error: Error) => void;
  /** A handler threw: pg-boss only marks the job failed (or to retry) and says nothing, so it is reported here. */
  readonly onJobFailed: (failure: JobFailure) => void;
  /** Graceful stop: how long running jobs may take to finish (SHUTDOWN_GRACE_SECONDS). */
  readonly stopTimeoutMs?: number;
  /**
   * JOBS_MIGRATE. false (production default, ADR-0019): the runtime roles have no DDL rights, so pg-boss neither creates
   * nor migrates its schema at start; the migrate job runs `pg-boss migrate` as the migrator. true (development, tests):
   * it does both.
   */
  readonly migrate: boolean;
  /** D68: connections of pg-boss's pool (pg-boss also keeps one LISTEN connection). */
  readonly poolMax?: number;
}

/** The only file that imports pg-boss (ADR-0002 §2, ADR-0014). Queue tables live in the `JOBS_SCHEMA` schema. */
export class PgBossJobQueue implements JobQueue, JobRegistry, QueueActivity {
  private readonly boss: PgBoss;
  private readonly ensured = new Set<string>();

  constructor(
    private readonly settings: PgBossSettings,
    private readonly catalog: JobCatalog,
  ) {
    const isWorker = settings.role === 'worker';
    this.boss = new PgBoss({
      connectionString: settings.connectionString,
      schema: settings.schema,
      supervise: isWorker,
      schedule: isWorker,
      migrate: settings.migrate,
      createSchema: settings.migrate,
      ...(settings.poolMax === undefined ? {} : { max: settings.poolMax }),
    });
    this.boss.on('error', settings.onError);
  }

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
    await this.ensureQueue(job);
    return this.boss.send(job.name, data, {
      singletonKey: options.key,
      startAfter: options.startAfterSeconds,
    });
  }

  /** api: start for sending only. worker: also consume every handled queue and apply schedules. */
  async start(): Promise<void> {
    await this.boss.start();
    if (this.settings.role !== 'worker') return;
    for (const registered of this.catalog.handlerList()) await this.consume(registered);
    for (const { job, cron, data } of this.catalog.scheduleList()) {
      await this.ensureQueue(job);
      await this.boss.schedule(job.name, cron, data, { tz: this.settings.timeZone });
    }
  }

  /** pg-boss's own record: every consuming worker notes each fetch that returned (with or without jobs). */
  lastFetchAt(): number | null {
    const fetched = this.boss.getWipData().flatMap((w) => (w.lastFetchedOn === null ? [] : [w.lastFetchedOn]));
    return fetched.length === 0 ? null : Math.max(...fetched);
  }

  async stop(): Promise<void> {
    await this.boss.stop({ graceful: true, timeout: this.settings.stopTimeoutMs ?? 30_000 });
  }

  private async consume({ job, handler }: RegisteredHandler): Promise<void> {
    await this.ensureQueue(job);
    await this.boss.work<JsonObject>(job.name, async (jobs: Job<JsonObject>[]) => {
      for (const item of jobs) await this.runOne(job.name, handler, item);
    });
  }

  /** Reports a failure and passes it on: pg-boss must still see it, to retry the job. */
  private async runOne(name: string, handler: JobHandler<JsonObject>, item: Job<JsonObject>): Promise<void> {
    const { id: jobId, retryCount } = item;
    try {
      await handler(item.data, { jobId, retryCount });
    } catch (error) {
      this.settings.onJobFailed({ job: name, jobId, retryCount, error });
      throw error;
    }
  }

  private async ensureQueue(job: JobDefinition<JsonObject>): Promise<void> {
    if (this.ensured.has(job.name)) return;
    const existing = await this.boss.getQueue(job.name);
    if (existing === null) {
      // Keep `partition` unset (false): createQueue is then an INSERT into <schema>.queue only, no DDL, so the runtime
      // roles (DML only, ADR-0019) can create queues. `partition: true` would CREATE a table per queue.
      await this.boss.createQueue(job.name, {
        policy: POLICY[job.options.concurrency],
        retryLimit: job.options.retryLimit,
        retryDelay: job.options.retryDelaySeconds,
        retryBackoff: true,
        expireInSeconds: job.options.expireInSeconds,
      });
    }
    this.ensured.add(job.name);
  }
}
