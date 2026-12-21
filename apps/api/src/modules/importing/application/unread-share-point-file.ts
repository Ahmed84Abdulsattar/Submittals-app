import { randomUUID } from 'node:crypto';
import { Inject, Injectable, Logger } from '@nestjs/common';
import type { FileRejectCode } from '@innovo/contracts';
import { CLOCK, type Clock } from '../../../platform/clock';
import {
  FILE_REPOSITORY,
  IMPORT_UNIT_OF_WORK,
  RUN_REPOSITORY,
  type FileRepository,
  type FileWrite,
  type RunRepository,
  type RunWrite,
  type UnitOfWork,
} from './ports';
import { RunEvents } from './run-events';
import { ZERO_COUNTS } from './run-records';
import type { SharePointVersion } from './share-point-version';

interface Reason {
  readonly code: FileRejectCode;
  readonly message: string;
}

interface Unread {
  readonly version: SharePointVersion;
  readonly itemId: string;
  readonly status: 'REJECTED' | 'FAILED';
  readonly reason: Reason;
}

interface Ids {
  readonly fileId: string;
  readonly runId: string;
  readonly projectId: string | null;
}

const NOT_DOWNLOADED: Reason = {
  code: 'FILE_UNREADABLE',
  message: 'The file could not be downloaded from SharePoint; the last good data is unchanged. Save the file again to have it read, or sync the log from the project.',
};

/**
 * Leaves a trace of a SharePoint version whose bytes never reached the app: a run of the project that earlier versions of
 * the item belong to, or of no project for an item never read before (its code is in the file). Admins see both under
 * "Needs your attention".
 */
@Injectable()
export class UnreadSharePointFile {
  private readonly logger = new Logger('SharePointFile');

  constructor(
    @Inject(CLOCK) private readonly clock: Clock,
    @Inject(FILE_REPOSITORY) private readonly files: FileRepository,
    @Inject(RUN_REPOSITORY) private readonly runs: RunRepository,
    @Inject(IMPORT_UNIT_OF_WORK) private readonly uow: UnitOfWork,
    @Inject(RunEvents) private readonly events: RunEvents,
  ) {}

  /** Refused for good: this version counts as read. */
  async refused(version: SharePointVersion, itemId: string, reason: Reason): Promise<void> {
    this.logger.warn(`"${pathOf(version)}" was refused: ${reason.code}: ${reason.message}`);
    await this.save({ version, itemId, status: 'REJECTED', reason });
  }

  /** Every try to download it failed; the version does not count as read. */
  async failed(version: SharePointVersion, itemId: string): Promise<void> {
    this.logger.error(`"${pathOf(version)}" could not be downloaded; this version was not read`);
    try {
      await this.save({ version, itemId, status: 'FAILED', reason: NOT_DOWNLOADED });
    } catch (secondary) {
      // The download error is the one to report, so this one is only logged.
      this.logger.error('The failed download could not be recorded', secondary instanceof Error ? secondary.stack : String(secondary));
    }
  }

  private async save(unread: Unread): Promise<void> {
    const projectId = (await this.files.newestOfItem(unread.itemId))?.projectId ?? null;
    // A version that failed before is retried every day: its new failure updates the earlier record instead of adding one.
    const earlier = unread.status === 'FAILED' ? await this.files.failedSharePointVersion(unread.itemId, unread.version.eTag) : null;
    const ids: Ids = { fileId: earlier?.fileId ?? randomUUID(), runId: earlier?.runId ?? randomUUID(), projectId };
    const run = runOf(unread, ids, this.clock.now());
    await this.uow.run(async () => {
      await this.files.save(fileOf(unread, ids));
      await this.runs.save(run);
    });
    await this.events.announce(run);
  }
}

const pathOf = ({ folderPath, fileName }: SharePointVersion): string => `${folderPath}/${fileName}`;

function fileOf({ version, itemId }: Unread, { fileId, runId, projectId }: Ids): FileWrite {
  return {
    id: fileId,
    projectId,
    logType: version.logType,
    source: 'UNIFIED',
    origin: 'SHAREPOINT',
    sharepointItemId: itemId,
    eTag: version.eTag,
    path: pathOf(version),
    fileName: version.fileName,
    lastModifiedAt: new Date(version.lastModifiedAt),
    sizeBytes: version.sizeBytes,
    sha256: null,
    storageKey: null,
    templateVersion: null,
    profileId: null,
    status: 'REJECTED',
    lastSyncRunId: runId,
    replacesFileId: null,
    dashboardFigures: null,
    createdBy: null,
  };
}

function runOf({ version, status, reason }: Unread, { fileId, runId, projectId }: Ids, at: Date): RunWrite {
  return {
    id: runId,
    fileId,
    projectId,
    logType: version.logType,
    source: 'UNIFIED',
    trigger: 'SCHEDULE',
    dryRun: false,
    status,
    startedAt: at,
    finishedAt: at,
    fileETag: version.eTag,
    fileLastModifiedAt: new Date(version.lastModifiedAt),
    templateVersion: null,
    counts: ZERO_COUNTS,
    rejectReason: reason,
    fileWarnings: [],
    createdProject: false,
    createdBy: null,
    holds: [],
    holdDecision: 'CONFIRMED',
    warnings: [],
    skipped: [],
  };
}
