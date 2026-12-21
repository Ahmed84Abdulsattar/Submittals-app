import { Inject, Injectable, type OnModuleInit } from '@nestjs/common';
import { JOB_QUEUE, JOB_REGISTRY, type JobQueue, type JobRegistry } from '../../../platform/jobs';
import { ProjectNotFoundError } from '../domain/errors';
import { RegisterFreshness, RegisterIndexLogJob, RegisterIndexScanJob } from './register-freshness';

/**
 * Every 10 minutes the worker looks for stale register indexes (ADR-0029 section 2: the day change, settings changes
 * that touch no row, a new REGISTER_INDEX_REVISION after a deploy, the first fill) and builds each in its own job.
 */
const SCAN_CRON = '*/10 * * * *';

@Injectable()
export class RegisterIndexJobsRegistration implements OnModuleInit {
  constructor(
    @Inject(JOB_QUEUE) private readonly queue: JobQueue,
    @Inject(JOB_REGISTRY) private readonly registry: JobRegistry,
    @Inject(RegisterFreshness) private readonly freshness: RegisterFreshness,
  ) {}

  onModuleInit(): void {
    this.registry.handle(RegisterIndexLogJob, async ({ projectId, logType }) => {
      try {
        await this.freshness.refresh(projectId, logType, 'wait');
      } catch (error) {
        // The project was deleted since the scan: its index went with it.
        if (!(error instanceof ProjectNotFoundError)) throw error;
      }
    });
    this.registry.handle(RegisterIndexScanJob, async () => {
      for (const log of await this.freshness.staleLogs())
        await this.queue.send(RegisterIndexLogJob, log, { key: `${log.projectId}:${log.logType}` });
    });
    this.registry.schedule(RegisterIndexScanJob, SCAN_CRON, {});
  }
}
