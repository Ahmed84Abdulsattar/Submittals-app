import type { LogType } from '@innovo/domain';
import { defineJob } from '../../../platform/jobs';

/** The jobs of `submittals` and their schedules (ADR-0014). Handlers: jobs.registration.ts. */

/** Finds the stale logs and sends one `RegisterIndexLogJob` each (ADR-0029 section 2). */
export const RegisterIndexScanJob = defineJob<Record<string, never>>('submittals.register-index-scan', {
  concurrency: 'one-waiting-one-active',
});

/** Builds the register index of one log when it is stale; key `<projectId>:<logType>`, a duplicate waiting one dropped. */
export const RegisterIndexLogJob = defineJob<{ projectId: string; logType: LogType }>('submittals.register-index-log', {
  concurrency: 'one-waiting-one-active',
});

/**
 * Every 10 minutes the worker looks for stale register indexes (ADR-0029 section 2: the day change, settings changes
 * that touch no row, a new REGISTER_INDEX_REVISION after a deploy, the first fill) and builds each in its own job.
 */
export const REGISTER_INDEX_SCAN_CRON = '*/10 * * * *';

/** One log (project + log type) to reclassify; one at a time per log. */
export const ReclassifyLogJob = defineJob<{ projectId: string; logType: LogType }>('submittals.reclassify-log', {
  concurrency: 'one-active',
});

/** Looks for logs that still store an old discipline code and enqueues them (cheap when there are none). */
export const ReclassifyScanJob = defineJob<Record<string, never>>('submittals.reclassify-scan', {
  concurrency: 'one-waiting-one-active',
});

/**
 * Every night the worker scans for stored disciplines that are not canonical (D48, ADR-0017 A7), e.g. after a restore of
 * old data; normally it finds nothing and enqueues nothing.
 */
export const RECLASSIFY_SCAN_CRON = '40 1 * * *';
