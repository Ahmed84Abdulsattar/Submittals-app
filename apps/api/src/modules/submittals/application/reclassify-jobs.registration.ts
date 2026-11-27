import type { LogType } from '@innovo/domain';
import { Inject, Injectable, type OnModuleInit } from '@nestjs/common';
import { JOB_QUEUE, JOB_REGISTRY, defineJob, type JobQueue, type JobRegistry } from '../../../platform/jobs';
import { FindLogsToReclassify, ReclassifyLog } from './reclassify';

type ReclassifyLogData = { projectId: string; logType: LogType };

/** One log (project + log type) to reclassify; one at a time per log. */
export const ReclassifyLogJob = defineJob<ReclassifyLogData>('submittals.reclassify-log', { concurrency: 'one-active' });
/** Looks for logs that still store an old discipline code and enqueues them (cheap when there are none). */
export const ReclassifyScanJob = defineJob<Record<string, never>>('submittals.reclassify-scan', {
  concurrency: 'one-waiting-one-active',
});

/**
 * Every 10 minutes the worker scans for stored disciplines that are not canonical (D48, ADR-0017 A7): right after the
 * migration that is every existing log once; afterwards the scan finds nothing and enqueues nothing.
 */
const SCAN_CRON = '*/10 * * * *';

@Injectable()
export class ReclassifyJobsRegistration implements OnModuleInit {
  constructor(
    @Inject(JOB_QUEUE) private readonly queue: JobQueue,
    @Inject(JOB_REGISTRY) private readonly registry: JobRegistry,
    @Inject(FindLogsToReclassify) private readonly find: FindLogsToReclassify,
    @Inject(ReclassifyLog) private readonly reclassify: ReclassifyLog,
  ) {}

  onModuleInit(): void {
    this.registry.handle(ReclassifyLogJob, async ({ projectId, logType }) => {
      await this.reclassify.execute(projectId, logType);
    });
    this.registry.handle(ReclassifyScanJob, async () => {
      for (const log of await this.find.execute())
        await this.queue.send(ReclassifyLogJob, log, { key: `${log.projectId}:${log.logType}` });
    });
    this.registry.schedule(ReclassifyScanJob, SCAN_CRON, {});
  }
}
