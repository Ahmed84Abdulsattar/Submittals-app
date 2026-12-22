import { Inject, Injectable, type OnModuleInit } from '@nestjs/common';
import { JOB_QUEUE, JOB_REGISTRY, type JobQueue, type JobRegistry } from '../../../platform/jobs';
import { ProjectNotFoundError } from '../domain/errors';
import {
  RECLASSIFY_SCAN_CRON,
  REGISTER_INDEX_SCAN_CRON,
  ReclassifyLogJob,
  ReclassifyScanJob,
  RegisterIndexLogJob,
  RegisterIndexScanJob,
} from './jobs';
import { FindLogsToReclassify, ReclassifyLog } from './reclassify';
import { RegisterFreshness } from './register-freshness';

/** Registers the handlers and schedules of `submittals` (API and worker both collect them; only the worker runs them). */
@Injectable()
export class SubmittalsJobsRegistration implements OnModuleInit {
  constructor(
    @Inject(JOB_QUEUE) private readonly queue: JobQueue,
    @Inject(JOB_REGISTRY) private readonly registry: JobRegistry,
    @Inject(RegisterFreshness) private readonly freshness: RegisterFreshness,
    @Inject(FindLogsToReclassify) private readonly find: FindLogsToReclassify,
    @Inject(ReclassifyLog) private readonly reclassify: ReclassifyLog,
  ) {}

  onModuleInit(): void {
    this.registerIndex();
    this.registerReclassify();
  }

  private registerIndex(): void {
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
    this.registry.schedule(RegisterIndexScanJob, REGISTER_INDEX_SCAN_CRON, {});
  }

  private registerReclassify(): void {
    this.registry.handle(ReclassifyLogJob, async ({ projectId, logType }) => {
      await this.reclassify.execute(projectId, logType);
    });
    this.registry.handle(ReclassifyScanJob, async () => {
      for (const log of await this.find.execute())
        await this.queue.send(ReclassifyLogJob, log, { key: `${log.projectId}:${log.logType}` });
    });
    this.registry.schedule(ReclassifyScanJob, RECLASSIFY_SCAN_CRON, {});
  }
}
