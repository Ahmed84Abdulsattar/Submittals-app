import { Inject, Injectable, type OnModuleInit } from '@nestjs/common';
import { EVENT_BUS, type EventBus } from '../../../platform/events';
import { JOB_QUEUE, JOB_REGISTRY, defineJob, type JobQueue, type JobRegistry } from '../../../platform/jobs';
import { CLOCK, type Clock } from '../../../platform/clock';
import { SourceFileChanged, SourceFilesGone, type SourceFilesGonePayload } from '../../integrations/sharepoint';
import { FILE_REPOSITORY, type FileRepository } from './ports';
import type { SharePointVersion } from './share-point-version';
import { SyncSharePointFile } from './sync-share-point-file.use-case';

/**
 * The sync job of one SharePoint file version. Concurrency `one-active` per source file reference; the project-level
 * serialisation is the advisory lock inside the sync transaction (the API and the worker are separate processes).
 */
export const SyncFileJob = defineJob<SharePointVersion>('importing.sync-file', { concurrency: 'one-active' });

/**
 * Notes which files left their watched SharePoint folder (admins see them on the Import page); their data stays live.
 * After a full listing, every known item that is not in it left too (ADR-0008 A4).
 */
export const MarkGoneFilesJob = defineJob<SourceFilesGonePayload>('importing.mark-gone-files');

/**
 * `SourceFileChanged` (SharePoint poll) starts a durable job; the handler only enqueues (ADR-0014: work that must not be
 * lost belongs in a job); the poll announces again what could not be queued. Manual uploads are not announced: the upload
 * endpoint answers with its own run.
 */
@Injectable()
export class SyncJobsRegistration implements OnModuleInit {
  constructor(
    @Inject(EVENT_BUS) private readonly bus: EventBus,
    @Inject(JOB_QUEUE) private readonly queue: JobQueue,
    @Inject(JOB_REGISTRY) private readonly registry: JobRegistry,
    @Inject(SyncSharePointFile) private readonly handler: SyncSharePointFile,
    @Inject(FILE_REPOSITORY) private readonly files: FileRepository,
    @Inject(CLOCK) private readonly clock: Clock,
  ) {}

  onModuleInit(): void {
    this.registry.handle(SyncFileJob, async (data, { retryCount }) => {
      await this.handler.execute(data, retryCount >= SyncFileJob.options.retryLimit);
    });
    this.registry.handle(MarkGoneFilesJob, async ({ itemIds, listed }) => {
      const now = this.clock.now();
      if (itemIds.length > 0) await this.files.markGone(itemIds, now);
      if (listed !== undefined) await this.files.markGoneExcept(listed.itemIds, new Date(listed.at), now);
    });
    this.bus.subscribe(SourceFilesGone, async ({ payload }) => {
      await this.queue.send(MarkGoneFilesJob, payload);
    });
    this.bus.subscribe(SourceFileChanged, async (event) => {
      const { payload } = event;
      if (payload.origin !== 'sharepoint') return;
      await this.queue.send(
        SyncFileJob,
        {
          sourceFileRef: payload.sourceFileRef,
          logType: payload.logType,
          eTag: payload.eTag,
          fileName: payload.fileName,
          folderPath: payload.folderPath,
          lastModifiedAt: payload.lastModifiedAt,
          sizeBytes: payload.sizeBytes,
        },
        { key: payload.sourceFileRef },
      );
    });
  }
}
