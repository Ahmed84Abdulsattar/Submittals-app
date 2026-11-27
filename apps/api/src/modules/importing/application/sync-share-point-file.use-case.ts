import { Inject, Injectable } from '@nestjs/common';
import type { LogType } from '@innovo/domain';
import { SOURCE_FILES, parseSourceRef, type SourceFilesPort } from '../../integrations/sharepoint';
import { FILE_REPOSITORY, SYSTEM_ACTOR, type FileRepository } from './ports';
import { SyncFile } from './sync-file.use-case';

/** What the job carries: one SharePoint file version, as `SourceFileChanged` announced it. */
export type SharePointVersion = {
  readonly sourceFileRef: string;
  readonly logType: LogType;
  readonly eTag: string;
  readonly fileName: string;
  readonly folderPath: string;
  /** ISO 8601 UTC. */
  readonly lastModifiedAt: string;
};

export type SharePointSyncResult = 'applied' | 'already-read' | 'not-sharepoint';

/**
 * The sync job for one SharePoint file version (docs/02 section 6): skip a version already read (same item and eTag),
 * download it, and run the same pipeline as an upload, as the system. The project comes from cell C4; an unknown
 * code starts a pending project. A rejected file is recorded and never replaces the last good data.
 */
@Injectable()
export class SyncSharePointFile {
  constructor(
    @Inject(FILE_REPOSITORY) private readonly files: FileRepository,
    @Inject(SOURCE_FILES) private readonly sources: SourceFilesPort,
    @Inject(SyncFile) private readonly sync: SyncFile,
  ) {}

  async execute(version: SharePointVersion): Promise<SharePointSyncResult> {
    const ref = parseSourceRef(version.sourceFileRef);
    if (ref.kind !== 'sharepoint') return 'not-sharepoint';
    if ((await this.files.findSharePointVersion(ref.itemId, version.eTag)) !== null) return 'already-read';
    const bytes = await this.sources.download(version.sourceFileRef);
    await this.sync.execute({
      actor: SYSTEM_ACTOR,
      projectId: null,
      fileName: version.fileName,
      bytes,
      logType: version.logType,
      dryRun: false,
      trigger: 'SCHEDULE',
      origin: 'SHAREPOINT',
      force: false,
      failIfBusy: false,
      sharepoint: {
        itemId: ref.itemId,
        eTag: version.eTag,
        path: `${version.folderPath}/${version.fileName}`,
        lastModifiedAt: version.lastModifiedAt,
      },
      legacy: null,
    });
    return 'applied';
  }
}
