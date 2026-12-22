import { PgBoss, type Job } from 'pg-boss';
import type { JsonObject } from '../../json';
import type { JobCatalog, RegisteredHandler } from '../job-catalog';
import type { JobFailure, JobRun } from '../job-failure';
import { queueDrift, queueSettingsOf, staleSchedules, type StoredQueue } from './pg-boss-reconcile';
import type {
  JobDefinition,
  JobHandler,
  JobQueue,
  JobRegistry,
  ProcessRole,
  QueueActivity,
  SendJobOptions,
} from '../job';

/** A line for the log: what the worker changed in the stored queues and schedules at start, or could not change. */
export interface QueueNotice {
  readonly level: 'info' | 'warn';
  readonly msg: string;
  readonly job: string;
  readonly [field: string]: unknown;
}

export interface PgBossSettings {
  readonly connectionString: string;
  readonly schema: string;
  readonly role: ProcessRole;
  readonly timeZone: string;
  readonly onError: (error: Error) => void;
  /** A handler threw: pg-boss only marks the job failed (or to retry) and says nothing, so it is reported here. */
  readonly onJobFailed: (failure: JobFailure) => void;
  /** A handler finished: with `onJobFailed`, one line per job attempt (name, id, duration, outcome). */
  readonly onJobDone?: (run: JobRun) => void;
  /** The worker reconciled a stored schedule or queue with the definitions (ADR-0014). */
  readonly onNotice?: (notice: QueueNotice) => void;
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

  /**
   * api: start for sending only. worker: also consume every handled queue, apply the schedules and remove the stored
   * schedules no module declares any more (pg-boss keeps a schedule until it is removed).
   */
  async start(): Promise<void> {
    await this.boss.start();
    if (this.settings.role !== 'worker') return;
    for (const registered of this.catalog.handlerList()) await this.consume(registered);
    const schedules = this.catalog.scheduleList();
    for (const { job, cron, data } of schedules) {
      await this.ensureQueue(job);
      await this.boss.schedule(job.name, cron, data, { tz: this.settings.timeZone });
    }
    await this.removeStaleSchedules(new Set(schedules.map((s) => s.job.name)));
  }

  /** pg-boss's own record: every consuming worker notes each fetch that returned (with or without jobs). */
  lastFetchAt(): number | null {
    const fetched = this.boss.getWipData().flatMap((w) => (w.lastFetchedOn === null ? [] : [w.lastFetchedOn]));
    return fetched.length === 0 ? null : Math.max(...fetched);
  }

  async stop(): Promise<void> {
    await this.boss.stop({ graceful: true, timeout: this.settings.stopTimeoutMs ?? 30_000 });
  }

  private async removeStaleSchedules(wanted: ReadonlySet<string>): Promise<void> {
    for (const stale of staleSchedules(await this.boss.getSchedules(), wanted)) {
      await this.boss.unschedule(stale.name, stale.key);
      this.settings.onNotice?.({ level: 'info', msg: `Schedule of ${stale.name} removed: no module declares it`, job: stale.name });
    }
  }

  private async consume({ job, handler }: RegisteredHandler): Promise<void> {
    await this.ensureQueue(job);
    await this.boss.work<JsonObject>(job.name, async (jobs: Job<JsonObject>[]) => {
      for (const item of jobs) await this.runOne(job.name, handler, item);
    });
  }

  /** Reports every attempt; a failure is passed on as well: pg-boss must still see it, to retry the job. */
  private async runOne(name: string, handler: JobHandler<JsonObject>, item: Job<JsonObject>): Promise<void> {
    const { id: jobId, retryCount } = item;
    const started = performance.now();
    const ms = (): number => Math.round(performance.now() - started);
    try {
      await handler(item.data, { jobId, retryCount });
    } catch (error) {
      this.settings.onJobFailed({ job: name, jobId, retryCount, ms: ms(), error });
      throw error;
    }
    this.settings.onJobDone?.({ job: name, jobId, retryCount, ms: ms() });
  }

  private async ensureQueue(job: JobDefinition<JsonObject>): Promise<void> {
    if (this.ensured.has(job.name)) return;
    const existing = await this.boss.getQueue(job.name);
    // Keep `partition` unset (false): createQueue is then an INSERT into <schema>.queue only, no DDL, so the runtime
    // roles (DML only, ADR-0019) can create queues. `partition: true` would CREATE a table per queue.
    if (existing === null) await this.boss.createQueue(job.name, queueSettingsOf(job));
    else if (this.settings.role === 'worker') await this.reconcileQueue(job, existing);
    this.ensured.add(job.name);
  }

  /** The worker brings a stored queue's retry and expiry options in line with the definition; a policy it can only report. */
  private async reconcileQueue(job: JobDefinition<JsonObject>, stored: StoredQueue): Promise<void> {
    const wanted = queueSettingsOf(job);
    const { update, storedPolicy } = queueDrift(stored, wanted);
    if (Object.keys(update).length > 0) {
      await this.boss.updateQueue(job.name, update);
      this.settings.onNotice?.({ level: 'info', msg: `Queue ${job.name} options updated`, job: job.name, ...update });
    }
    if (storedPolicy !== null) {
      this.settings.onNotice?.({
        level: 'warn',
        msg: `Queue ${job.name} keeps policy ${storedPolicy}; the definition asks for ${wanted.policy} (pg-boss cannot change it in place)`,
        job: job.name,
      });
    }
  }
}
