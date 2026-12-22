import { Inject, Injectable, Logger, type OnModuleInit } from '@nestjs/common';
import { CLOCK, type Clock } from '../../../platform/clock';
import { EVENT_BUS, type EventBus } from '../../../platform/events';
import { JOB_QUEUE, JOB_REGISTRY, type JobQueue, type JobRegistry } from '../../../platform/jobs';
import { SourceFileChanged, SourceFilesGone } from '../../integrations/sharepoint';
import {
  MarkGoneFilesJob,
  PRUNE_FILE_HISTORY_CRON,
  PRUNE_RUN_DETAILS_CRON,
  PruneFileHistoryJob,
  PruneRunDetailsJob,
  SWEEP_UPLOADS_CRON,
  SweepUploadsJob,
  SyncFileJob,
} from './jobs';
import { FILE_REPOSITORY, type FileRepository } from './ports';
import { PruneFileHistory } from './prune-file-history.use-case';
import { PruneRunDetails } from './prune-run-details.use-case';
import { SweepUploads } from './sweep-uploads.use-case';
import { SyncSharePointFile } from './sync-share-point-file.use-case';

/**
 * Registers the handlers and schedules of `importing` (API and worker both collect them; only the worker runs them).
 * `SourceFileChanged` (SharePoint poll) starts a durable job; the handler only enqueues (ADR-0014: work that must not be
 * lost belongs in a job); the poll announces again what could not be queued. Manual uploads are not announced: the upload
 * endpoint answers with its own run.
 */
@Injectable()
export class ImportingJobsRegistration implements OnModuleInit {
  private readonly logger = new Logger('ImportingJobs');

  constructor(
    @Inject(EVENT_BUS) private readonly bus: EventBus,
    @Inject(JOB_QUEUE) private readonly queue: JobQueue,
    @Inject(JOB_REGISTRY) private readonly registry: JobRegistry,
    @Inject(SyncSharePointFile) private readonly sharePointFile: SyncSharePointFile,
    @Inject(FILE_REPOSITORY) private readonly files: FileRepository,
    @Inject(CLOCK) private readonly clock: Clock,
    @Inject(PruneRunDetails) private readonly runDetails: PruneRunDetails,
    @Inject(PruneFileHistory) private readonly fileHistory: PruneFileHistory,
    @Inject(SweepUploads) private readonly uploads: SweepUploads,
  ) {}

  onModuleInit(): void {
    this.registerSync();
    this.registerHousekeeping();
  }

  private registerSync(): void {
    this.registry.handle(SyncFileJob, async (data, { retryCount }) => {
      await this.sharePointFile.execute(data, retryCount >= SyncFileJob.options.retryLimit);
    });
    this.registry.handle(MarkGoneFilesJob, async ({ itemIds, listed }) => {
      const now = this.clock.now();
      if (itemIds.length > 0) await this.files.markGone(itemIds, now);
      if (listed !== undefined) await this.files.markGoneExcept(listed.itemIds, new Date(listed.at), now);
    });
    this.bus.subscribe(SourceFilesGone, async ({ payload }) => {
      await this.queue.send(MarkGoneFilesJob, payload);
    });
    this.bus.subscribe(SourceFileChanged, async ({ payload }) => {
      if (payload.origin !== 'sharepoint') return;
      const { sourceFileRef, logType, eTag, fileName, folderPath, lastModifiedAt, sizeBytes } = payload;
      const version = { sourceFileRef, logType, eTag, fileName, folderPath, lastModifiedAt, sizeBytes };
      await this.queue.send(SyncFileJob, version, { key: sourceFileRef });
    });
  }

  private registerHousekeeping(): void {
    this.registry.handle(PruneRunDetailsJob, async () => {
      const deleted = await this.runDetails.execute();
      if (deleted > 0) this.logger.log(`${deleted} row warnings of replaced files deleted`);
    });
    this.registry.schedule(PruneRunDetailsJob, PRUNE_RUN_DETAILS_CRON, {});
    this.registry.handle(PruneFileHistoryJob, async () => {
      const { deleted } = await this.fileHistory.execute();
      if (deleted > 0) this.logger.log(`${deleted} replaced or refused files forgotten`);
    });
    this.registry.schedule(PruneFileHistoryJob, PRUNE_FILE_HISTORY_CRON, {});
    this.registry.handle(SweepUploadsJob, async () => {
      const { deleted } = await this.uploads.execute();
      if (deleted > 0) this.logger.log(`${deleted} unused file copies deleted`);
    });
    this.registry.schedule(SweepUploadsJob, SWEEP_UPLOADS_CRON, {});
  }
}
