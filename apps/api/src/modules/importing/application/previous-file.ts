import { Inject, Injectable } from '@nestjs/common';
import { FILE_REPOSITORY, RUN_REPOSITORY, type FileRepository, type RunRepository, type StoredFile } from './ports';

/**
 * The file a project goes back to when `file` stops being the one in use (undo, delete): the legacy file it replaced, else the
 * file of the newest applied import before it that still exists and was not undone. Null: the log becomes empty.
 */
@Injectable()
export class PreviousFile {
  constructor(
    @Inject(FILE_REPOSITORY) private readonly files: FileRepository,
    @Inject(RUN_REPOSITORY) private readonly runs: RunRepository,
  ) {}

  async of(file: StoredFile, appliedAt?: Date): Promise<StoredFile | null> {
    if (file.projectId === null) return null;
    if (file.source === 'LEGACY') return file.replacesFileId === null ? null : this.files.get(file.replacesFileId);
    const own = appliedAt === undefined && file.lastSyncRunId !== null ? await this.runs.findAny(file.lastSyncRunId) : null;
    const at = appliedAt ?? (own === null ? new Date() : new Date(own.startedAt));
    const before = await this.runs.previousApplied(file.projectId, file.logType, file.source, at, file.id);
    return before === null ? null : this.files.get(before.fileId);
  }
}
