import {
  type DynamicModule,
  Global,
  Inject,
  Injectable,
  Logger,
  Module,
  type OnApplicationBootstrap,
  type OnModuleDestroy,
} from '@nestjs/common';
import { APP_CONFIG, type AppConfig } from '../config';
import { JobCatalog } from './job-catalog';
import { jobDoneFields, jobFailureFields } from './job-failure';
import { JOB_QUEUE, JOB_REGISTRY, type ProcessRole, type QueueActivity } from './job';
import { InMemoryJobQueue } from './infrastructure/in-memory-job-queue';
import { PgBossJobQueue } from './infrastructure/pg-boss-job-queue';

const ADAPTER = Symbol('JOB_QUEUE_ADAPTER');

interface Lifecycle {
  start(): Promise<void>;
  stop(): Promise<void>;
}

const isLifecycle = (adapter: object): adapter is Lifecycle => 'start' in adapter && 'stop' in adapter;
const hasActivity = (adapter: object): adapter is QueueActivity => 'lastFetchAt' in adapter;

/**
 * Starts the queue once every module has registered its handlers (onModuleInit runs before bootstrap). The graceful
 * shutdown (main.ts, worker.ts) calls `stop()` BEFORE closing the app, so running jobs finish while the database client
 * is still open; the module hook then finds it already stopped. `stop()` is idempotent.
 */
@Injectable()
export class JobsLifecycle implements OnApplicationBootstrap, OnModuleDestroy, QueueActivity {
  private stopping: Promise<void> | null = null;

  constructor(@Inject(ADAPTER) private readonly adapter: object) {}

  async onApplicationBootstrap(): Promise<void> {
    if (isLifecycle(this.adapter)) await this.adapter.start();
  }

  /** The worker's liveness signal (worker-heartbeat.ts); null for a queue that does not record its fetches. */
  lastFetchAt(): number | null {
    return hasActivity(this.adapter) ? this.adapter.lastFetchAt() : null;
  }

  stop(): Promise<void> {
    this.stopping ??= isLifecycle(this.adapter) ? this.adapter.stop() : Promise.resolve();
    return this.stopping;
  }

  onModuleDestroy(): Promise<void> {
    return this.stop();
  }
}

export interface JobsModuleOptions {
  readonly role: ProcessRole;
  /** `in-memory` for tests without a database. */
  readonly driver: 'pg-boss' | 'in-memory';
}

const logger = new Logger('Jobs');

/**
 * D68: pg-boss pool per role when JOBS_POOL_MAX is unset. The api only sends jobs (a small pool keeps the api role's
 * connection budget: see DATABASE_POOL_MAX in env.schema.ts); the worker runs them.
 */
export const DEFAULT_JOBS_POOL_MAX: Readonly<Record<ProcessRole, number>> = { api: 3, worker: 8 };

const createAdapter = (options: JobsModuleOptions, config: AppConfig): object => {
  const catalog = new JobCatalog();
  if (options.driver === 'in-memory') return new InMemoryJobQueue(catalog);
  return new PgBossJobQueue(
    {
      connectionString: config.database.url,
      schema: config.jobs.schema,
      role: options.role,
      timeZone: config.businessTimeZone,
      onError: (error) => logger.error(error.message, error.stack),
      // At error level: the `app-errors` alert (infra/azure/monitoring) counts these lines.
      onJobFailed: (failure) => logger.error(jobFailureFields(failure)),
      onJobDone: (run) => logger.log(jobDoneFields(run)),
      onNotice: ({ level, ...fields }) => (level === 'warn' ? logger.warn(fields) : logger.log(fields)),
      stopTimeoutMs: Math.max(1, config.shutdownGraceSeconds - 2) * 1000,
      migrate: config.jobs.migrate,
      poolMax: config.jobs.poolMax ?? DEFAULT_JOBS_POOL_MAX[options.role],
    },
    catalog,
  );
};

/** Global: inject `JOB_QUEUE` (send) in use cases, `JOB_REGISTRY` (handle / schedule) in module wiring. */
@Global()
@Module({})
export class JobsModule {
  static forRoot(options: JobsModuleOptions): DynamicModule {
    return {
      module: JobsModule,
      providers: [
        { provide: ADAPTER, inject: [APP_CONFIG], useFactory: (c: AppConfig) => createAdapter(options, c) },
        { provide: JOB_QUEUE, useExisting: ADAPTER },
        { provide: JOB_REGISTRY, useExisting: ADAPTER },
        JobsLifecycle,
      ],
      exports: [JOB_QUEUE, JOB_REGISTRY, JobsLifecycle],
    };
  }
}
