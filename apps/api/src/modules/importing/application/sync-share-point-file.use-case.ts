import { Inject, Injectable } from '@nestjs/common';
import type { LogType } from '@innovo/domain';
import { SOURCE_FILES, parseSourceRef, type SourceFilesPort } from '../../integrations/sharepoint';
import { FILE_REPOSITORY, SYSTEM_ACTOR, type FileRepository, type SharePointItem } from './ports';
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
 * A file that was announced is in its folder, so an earlier "no longer in its folder" ends here.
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
    await this.files.markFound(ref.itemId);
    if ((await this.files.findSharePointVersion(ref.itemId, version.eTag)) !== null) return 'already-read';
    const bytes = await this.sources.download(version.sourceFileRef);
    const item = { itemId: ref.itemId, eTag: version.eTag, path: `${version.folderPath}/${version.fileName}` };
    const outcome = await this.sync.execute({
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
      sharepoint: { ...item, lastModifiedAt: version.lastModifiedAt },
      legacy: null,
    });
    if (outcome.reused) await this.follow(outcome.run.fileId, item);
    return 'applied';
  }

  /** The log was deleted and the same file put back as a new item: follow that one, or the log would seem missing for ever. */
  private async follow(fileId: string, item: SharePointItem): Promise<void> {
    const file = await this.files.get(fileId);
    if (file !== null && file.origin === 'SHAREPOINT') await this.files.followItem(fileId, item);
  }
}
