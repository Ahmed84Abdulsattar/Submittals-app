import type { QueuePolicy, QueueResult, Schedule, UpdateQueueOptions } from 'pg-boss';
import type { JsonObject } from '../../json';
import type { JobConcurrency, JobDefinition } from '../job';

export const POLICY: Readonly<Record<JobConcurrency, QueuePolicy>> = {
  parallel: 'standard',
  'one-active': 'singleton',
  'one-waiting-one-active': 'stately',
};

/** The queue options a job definition asks for, in pg-boss's terms (createQueue and updateQueue). */
export interface QueueSettings {
  readonly policy: QueuePolicy;
  readonly retryLimit: number;
  readonly retryDelay: number;
  readonly retryBackoff: boolean;
  readonly expireInSeconds: number;
}

export const queueSettingsOf = (job: JobDefinition<JsonObject>): QueueSettings => ({
  policy: POLICY[job.options.concurrency],
  retryLimit: job.options.retryLimit,
  retryDelay: job.options.retryDelaySeconds,
  retryBackoff: true,
  expireInSeconds: job.options.expireInSeconds,
});

/** What differs between a stored queue and its definition. */
export interface QueueDrift {
  /** Options pg-boss can change in place (empty: nothing to update). */
  readonly update: UpdateQueueOptions;
  /** The stored policy when it differs: pg-boss cannot change a queue's policy in place. */
  readonly storedPolicy: QueuePolicy | null;
}

export type StoredQueue = Pick<QueueResult, 'policy' | 'retryLimit' | 'retryDelay' | 'retryBackoff' | 'expireInSeconds'>;

/** A queue keeps the options it was created with; a changed definition reaches it only through this comparison. */
export function queueDrift(stored: StoredQueue, wanted: QueueSettings): QueueDrift {
  const update: UpdateQueueOptions = {
    ...(stored.retryLimit === wanted.retryLimit ? {} : { retryLimit: wanted.retryLimit }),
    ...(stored.retryDelay === wanted.retryDelay ? {} : { retryDelay: wanted.retryDelay }),
    ...(stored.retryBackoff === wanted.retryBackoff ? {} : { retryBackoff: wanted.retryBackoff }),
    ...(stored.expireInSeconds === wanted.expireInSeconds ? {} : { expireInSeconds: wanted.expireInSeconds }),
  };
  const storedPolicy = stored.policy ?? 'standard';
  return { update, storedPolicy: storedPolicy === wanted.policy ? null : storedPolicy };
}

/**
 * Stored schedules no module asks for any more: a removed job, or a feature switched off (SharePoint disabled). They
 * would keep creating jobs that nobody consumes.
 */
export function staleSchedules(
  stored: readonly Pick<Schedule, 'name' | 'key'>[],
  wanted: ReadonlySet<string>,
): readonly Pick<Schedule, 'name' | 'key'>[] {
  return stored.filter((schedule) => schedule.key !== '' || !wanted.has(schedule.name));
}
