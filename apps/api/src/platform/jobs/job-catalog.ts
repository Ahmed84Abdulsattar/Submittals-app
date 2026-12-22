import { actorContext } from '../actor-context';
import type { JsonObject } from '../json';
import type { JobDefinition, JobHandler } from './job';

export interface RegisteredHandler {
  readonly job: JobDefinition<JsonObject>;
  readonly handler: JobHandler<JsonObject>;
}

export interface RegisteredSchedule {
  readonly job: JobDefinition<JsonObject>;
  readonly cron: string;
  readonly data: JsonObject;
}

/** Collects what modules declare during onModuleInit; adapters read it on application bootstrap. */
export class JobCatalog {
  private readonly handlers = new Map<string, RegisteredHandler>();
  private readonly schedules = new Map<string, RegisteredSchedule>();

  addHandler<TData extends JsonObject>(job: JobDefinition<TData>, handler: JobHandler<TData>): void {
    if (this.handlers.has(job.name)) {
      throw new TypeError(`Job "${job.name}" already has a handler`);
    }
    const typed = handler as JobHandler<JsonObject>;
    this.handlers.set(job.name, {
      job: job as JobDefinition<JsonObject>,
      // Jobs are system work (ADR-0019): every project, whoever enqueued them. Log lines of the job carry its id.
      handler: (data, context) =>
        actorContext.runAs({ kind: 'system', userId: null }, () => typed(data, context), {
          job: job.name,
          jobId: context.jobId,
        }),
    });
  }

  addSchedule<TData extends JsonObject>(job: JobDefinition<TData>, cron: string, data: TData): void {
    this.schedules.set(job.name, { job: job as JobDefinition<JsonObject>, cron, data });
  }

  handlerList(): readonly RegisteredHandler[] {
    return [...this.handlers.values()];
  }

  scheduleList(): readonly RegisteredSchedule[] {
    return [...this.schedules.values()];
  }

  handlerFor(name: string): RegisteredHandler | undefined {
    return this.handlers.get(name);
  }
}
