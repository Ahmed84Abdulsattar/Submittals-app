import { Inject, Injectable } from '@nestjs/common';
import { FileActionNotAllowedError, ImportUndoNotPossibleError, NotPermittedError, SourceFileNotFoundError } from '../domain/errors';
import { FILE_CATALOG, type FileCatalog } from './file-catalog';
import type { Actor } from './ports';
import { UndoImport } from './undo-import.use-case';

/** D32 "Undo import" from the Files page: undoes the newest import of the file (the previous file is used again). */
@Injectable()
export class UndoFile {
  constructor(
    @Inject(FILE_CATALOG) private readonly catalog: FileCatalog,
    @Inject(UndoImport) private readonly undo: UndoImport,
  ) {}

  /** Returns the id of the file used again, or null when the log is empty now. */
  async execute(actor: Actor, fileId: string): Promise<{ readonly restoredFileId: string | null }> {
    if (!actor.isAdmin) throw new NotPermittedError('sync:manage');
    const entry = await this.catalog.get(fileId);
    if (entry === null) throw new SourceFileNotFoundError(fileId);
    const { file } = entry;
    if (file.projectId === null || file.lastSyncRunId === null) throw new FileActionNotAllowedError('This file was never imported.');
    try {
      const result = await this.undo.execute(actor, file.projectId, file.lastSyncRunId);
      return { restoredFileId: result.restoredFileId };
    } catch (error) {
      throw error instanceof ImportUndoNotPossibleError ? new FileActionNotAllowedError(error.message) : error;
    }
  }
}
