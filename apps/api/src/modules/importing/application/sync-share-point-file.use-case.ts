import { Inject, Injectable } from '@nestjs/common';
import { MAX_IMPORT_BYTES } from '@innovo/importer';
import { SOURCE_FILES, SourceFileTooLargeError, parseSourceRef, type SourceFilesPort } from '../../integrations/sharepoint';
import { FILE_REPOSITORY, PROJECTS_DIRECTORY, SYSTEM_ACTOR, type FileRepository, type ProjectsDirectory, type SharePointItem } from './ports';
import type { SharePointVersion } from './share-point-version';
import { SyncFile } from './sync-file.use-case';
import { UnreadSharePointFile } from './unread-share-point-file';

export type SharePointSyncResult = 'applied' | 'already-read' | 'not-sharepoint' | 'too-large';

/**
 * The sync job for one SharePoint file version (docs/02 section 6): skip a version already read (same item and eTag),
 * download it, and run the same pipeline as an upload, as the system. The project comes from cell C4; an unknown
 * code starts an ACTIVE project, and a PENDING one becomes active, also when the same file had been uploaded before.
 * A rejected file is recorded and never replaces the last good data.
 * A file above the import limit is refused without a download. When the last try cannot download the file, that is recorded:
 * nothing announces this version again.
 * A file that was announced is in its folder, so an earlier "no longer in its folder" ends here.
 */
@Injectable()
export class SyncSharePointFile {
  constructor(
    @Inject(FILE_REPOSITORY) private readonly files: FileRepository,
    @Inject(SOURCE_FILES) private readonly sources: SourceFilesPort,
    @Inject(SyncFile) private readonly sync: SyncFile,
    @Inject(UnreadSharePointFile) private readonly unread: UnreadSharePointFile,
    @Inject(PROJECTS_DIRECTORY) private readonly projects: ProjectsDirectory,
  ) {}

  /** `lastTry`: the job is not tried again after this one. */
  async execute(version: SharePointVersion, lastTry = true): Promise<SharePointSyncResult> {
    const ref = parseSourceRef(version.sourceFileRef);
    if (ref.kind !== 'sharepoint') return 'not-sharepoint';
    await this.files.markFound(ref.itemId);
    if ((await this.files.findSharePointVersion(ref.itemId, version.eTag)) !== null) return 'already-read';
    const bytes = await this.download(version, ref.itemId, lastTry);
    if (bytes === null) return 'too-large';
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
    if (outcome.reused) {
      await this.follow(outcome.run.fileId, item);
      if (outcome.run.projectId !== null) await this.projects.activateFromSharePoint(outcome.run.projectId);
    }
    return 'applied';
  }

  /** Null: refused for its size (recorded; another try would end the same). */
  private async download(version: SharePointVersion, itemId: string, lastTry: boolean): Promise<Uint8Array | null> {
    try {
      if ((version.sizeBytes ?? 0) > MAX_IMPORT_BYTES) throw new SourceFileTooLargeError(MAX_IMPORT_BYTES);
      return await this.sources.download(version.sourceFileRef);
    } catch (error) {
      if (error instanceof SourceFileTooLargeError) {
        await this.unread.refused(version, itemId, { code: 'TOO_LARGE', message: `${error.message}. The last good data is unchanged.` });
        return null;
      }
      if (lastTry) await this.unread.failed(version, itemId);
      throw error;
    }
  }

  /** The log was deleted and the same file put back as a new item: follow that one, or the log would seem missing for ever. */
  private async follow(fileId: string, item: SharePointItem): Promise<void> {
    const file = await this.files.get(fileId);
    if (file !== null && file.origin === 'SHAREPOINT') await this.files.followItem(fileId, item);
  }
}
