import { Inject, Injectable } from '@nestjs/common';
import { CLOCK, type Clock } from '../../../platform/clock';
import { plainStatusOf } from '../domain/file-status';
import { FileNotDeletableError, ProjectArchivedError, NotPermittedError, SourceFileNotFoundError } from '../domain/errors';
import { FILE_CATALOG, type FileCatalog } from './file-catalog';
import { OldFormatLog } from './old-format-log';
import { PreviousFile } from './previous-file';
import {
  FILE_REPOSITORY,
  IMPORT_AUDIT,
  IMPORT_UNIT_OF_WORK,
  PROJECTS_DIRECTORY,
  SYNC_ROWS,
  type Actor,
  type FileRepository,
  type ImportAudit,
  type ProjectsDirectory,
  type StoredFile,
  type SyncRows,
  type UnitOfWork,
} from './ports';
import { FileRestorer } from './restore-file';
import type { RunResult } from './run-applier';
import { RunEvents } from './run-events';

/**
 * D32: an admin deletes an uploaded file, whatever its status: the file and its submittals go for good (the stored blob may
 * stay; the audit log stays). When the file is in use, the previous file is used again first (its submittals come back, the
 * ones shared by both keep their corrections and comments); with no previous file the old-format log that was put aside is
 * used again (ADR-0011 A4), else the log becomes empty. Audited.
 */
@Injectable()
export class DeleteFile {
  constructor(
    @Inject(CLOCK) private readonly clock: Clock,
    @Inject(PROJECTS_DIRECTORY) private readonly projects: ProjectsDirectory,
    @Inject(FILE_REPOSITORY) private readonly files: FileRepository,
    @Inject(FILE_CATALOG) private readonly catalog: FileCatalog,
    @Inject(SYNC_ROWS) private readonly rows: SyncRows,
    @Inject(IMPORT_UNIT_OF_WORK) private readonly uow: UnitOfWork,
    @Inject(FileRestorer) private readonly restorer: FileRestorer,
    @Inject(PreviousFile) private readonly previousOf: PreviousFile,
    @Inject(IMPORT_AUDIT) private readonly audit: ImportAudit,
    @Inject(RunEvents) private readonly events: RunEvents,
    @Inject(OldFormatLog) private readonly oldFormat: OldFormatLog,
  ) {}

  /** The older project route (D31): the file in use is refused here; only the new Files delete (D32) removes it. */
  async executeNotInUse(actor: Actor, projectId: string, fileId: string): Promise<void> {
    if (!actor.isAdmin) throw new NotPermittedError('sync:manage');
    const entry = await this.catalog.get(fileId);
    if (entry === null || entry.file.projectId !== projectId) throw new SourceFileNotFoundError(fileId);
    if (plainStatusOf({ status: entry.file.status, undoneAt: entry.undoneAt }) === 'IN_USE') {
      throw new FileNotDeletableError('The active file cannot be deleted. Undo its import first.');
    }
    await this.execute(actor, fileId);
  }

  /** Returns the file used again (null: none, or the file was not in use). */
  async execute(actor: Actor, fileId: string): Promise<{ readonly restoredFileId: string | null; readonly submittalsDeleted: number }> {
    if (!actor.isAdmin) throw new NotPermittedError('sync:manage');
    const entry = await this.catalog.get(fileId);
    if (entry === null) throw new SourceFileNotFoundError(fileId);
    const { file } = entry;
    if (file.projectId === null) return this.deleteUnmatched(actor, file);
    const inUse = plainStatusOf({ status: file.status, undoneAt: entry.undoneAt }) === 'IN_USE';
    const project = await this.projects.findById(file.projectId);
    if (inUse && project?.status === 'ARCHIVED') throw new ProjectArchivedError(project.code);
    const previous = inUse && project !== null ? await this.previousOf.of(file) : null;
    const bytes = previous === null ? null : await this.restorer.copyOf(previous);
    const oldLog = inUse && previous === null ? await this.oldFormat.behind(file) : null;
    const restoredFileId = previous?.id ?? oldLog?.files[0]?.id ?? null;
    const at = this.clock.now();
    const out = await this.uow.run(async () => {
      // The previous file comes back first: rows both files share move to it and so survive the purge below.
      const restored: RunResult | null =
        previous === null || bytes === null || project === null
          ? null
          : await this.restorer.reapply({ actor, file: previous, project, bytes, at, replacesFileId: previous.source === 'LEGACY' ? file.id : null });
      const deleted = await this.rows.purgeFile(file.id);
      if (oldLog !== null) await this.oldFormat.bringBack(oldLog, actor.userId);
      if (!(await this.files.deleteWithRuns(file.id))) throw new FileNotDeletableError('Something still depends on this file, so it was kept.');
      await this.audit.record({
        projectId: file.projectId,
        actorId: actor.userId,
        action: 'source-file.deleted',
        runId: file.id,
        detail: { fileName: file.fileName, status: file.status, submittalsDeleted: deleted, restoredFileId },
      });
      return { restored, deleted };
    });
    await out.restored?.afterCommit();
    if (out.restored !== null) await this.events.announce(out.restored.write);
    return { restoredFileId, submittalsDeleted: out.deleted };
  }

  /**
   * A refused file that belongs to no project has no submittals and nothing to put back. Its earlier versions go with it,
   * or the admins would see one of those in its place.
   */
  private async deleteUnmatched(actor: Actor, file: StoredFile): Promise<{ restoredFileId: string | null; submittalsDeleted: number }> {
    const sameItem = (f: StoredFile): boolean => f.projectId === null && f.sharepointItemId !== null && f.sharepointItemId === file.sharepointItemId;
    const versions = (await this.catalog.list({})).map((e) => e.file).filter((f) => f.id === file.id || sameItem(f));
    await this.uow.run(async () => {
      for (const { id } of versions) {
        if (!(await this.files.deleteWithRuns(id))) throw new FileNotDeletableError('Something still depends on this file, so it was kept.');
      }
      const detail = { fileName: file.fileName, status: file.status, submittalsDeleted: 0, restoredFileId: null };
      await this.audit.record({ projectId: null, actorId: actor.userId, action: 'source-file.deleted', runId: file.id, detail });
    });
    return { restoredFileId: null, submittalsDeleted: 0 };
  }
}
