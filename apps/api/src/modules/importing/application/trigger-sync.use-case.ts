import { Inject, Injectable } from '@nestjs/common';
import type { SyncRun } from '@innovo/contracts';
import type { LogType } from '@innovo/domain';
import { SOURCE_FILES, sharepointRef, type SourceFilesPort } from '../../integrations/sharepoint';
import { NoSourceFileError, SourceCopyMissingError } from '../domain/errors';
import { FILE_REPOSITORY, type Actor, type FileRepository, type StoredFile } from './ports';
import { SyncFile } from './sync-file.use-case';
import type { SyncRequest } from './sync-request';

/**
 * `POST /projects/{id}/sync`: re-reads the project's active unified file(s). A file that came from SharePoint is
 * fetched again (its current version); an uploaded one is read from its kept copy. Each is applied as a MANUAL run,
 * even when the bytes are unchanged (the run then reports every row as unchanged). Refuses while a sync is running.
 */
@Injectable()
export class TriggerSync {
  constructor(
    @Inject(FILE_REPOSITORY) private readonly files: FileRepository,
    @Inject(SOURCE_FILES) private readonly sources: SourceFilesPort,
    @Inject(SyncFile) private readonly sync: SyncFile,
  ) {}

  async execute(actor: Actor, projectId: string, logType: LogType | null): Promise<SyncRun> {
    const files = await this.files.activeUnified(projectId, logType);
    if (files.length === 0) throw new NoSourceFileError();
    let last: SyncRun | null = null;
    for (const file of files) last = (await this.sync.execute(await this.request(actor, projectId, file))).run;
    if (last === null) throw new NoSourceFileError();
    return last;
  }

  private async request(actor: Actor, projectId: string, file: StoredFile): Promise<SyncRequest> {
    const fromSharePoint = file.origin === 'SHAREPOINT' && file.sharepointItemId !== null;
    const ref = fromSharePoint ? sharepointRef(file.sharepointItemId ?? '') : file.storageKey;
    if (ref === null) throw new SourceCopyMissingError(file.fileName);
    const bytes = await this.sources.download(ref);
    const described = fromSharePoint ? await this.sources.describe(ref) : null;
    return {
      actor,
      projectId,
      fileName: described?.name ?? file.fileName,
      bytes,
      logType: file.logType,
      dryRun: false,
      trigger: 'MANUAL',
      origin: file.origin,
      force: true,
      failIfBusy: true,
      sharepoint:
        file.sharepointItemId === null
          ? null
          : {
              itemId: file.sharepointItemId,
              eTag: described?.eTag ?? file.eTag ?? '',
              path: file.path,
              lastModifiedAt: described?.lastModifiedAt ?? file.lastModifiedAt,
            },
      legacy: null,
    };
  }
}
