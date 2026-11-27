import { Inject, Injectable } from '@nestjs/common';
import type { SyncRun, UndoImportResult } from '@innovo/contracts';
import { CLOCK, type Clock } from '../../../platform/clock';
import { ImportUndoNotPossibleError, ProjectArchivedError, NotPermittedError, ProjectNotFoundError, SyncRunNotFoundError } from '../domain/errors';
import { isApplied } from '../domain/run-status';
import {
  FILE_REPOSITORY,
  IMPORT_AUDIT,
  IMPORT_UNIT_OF_WORK,
  PROJECTS_DIRECTORY,
  RUN_REPOSITORY,
  SYNC_ROWS,
  type Actor,
  type FileRepository,
  type ImportAudit,
  type ProjectsDirectory,
  type RunRepository,
  type StoredFile,
  type SyncRows,
  type UnitOfWork,
} from './ports';
import { PreviousFile } from './previous-file';
import { FileRestorer } from './restore-file';
import { RunEvents } from './run-events';

/**
 * D31: an admin undoes an applied import. The file that was active before comes back with its rows (it is read again from
 * its kept copy and applied like any sync); when there was none, the rows of the undone file are removed. The undone run
 * becomes DISCARDED and its file REJECTED, so it can be deleted afterwards. All in one transaction, audited.
 */
@Injectable()
export class UndoImport {
  constructor(
    @Inject(CLOCK) private readonly clock: Clock,
    @Inject(PROJECTS_DIRECTORY) private readonly projects: ProjectsDirectory,
    @Inject(FILE_REPOSITORY) private readonly files: FileRepository,
    @Inject(RUN_REPOSITORY) private readonly runs: RunRepository,
    @Inject(SYNC_ROWS) private readonly rows: SyncRows,
    @Inject(IMPORT_UNIT_OF_WORK) private readonly uow: UnitOfWork,
    @Inject(FileRestorer) private readonly restorer: FileRestorer,
    @Inject(PreviousFile) private readonly previousOf: PreviousFile,
    @Inject(IMPORT_AUDIT) private readonly audit: ImportAudit,
    @Inject(RunEvents) private readonly events: RunEvents,
  ) {}

  async execute(actor: Actor, projectId: string, runId: string): Promise<UndoImportResult> {
    if (!actor.isAdmin) throw new NotPermittedError('sync:manage');
    const project = await this.projects.findById(projectId);
    if (project === null) throw new ProjectNotFoundError(projectId);
    const run = await this.runs.find(projectId, runId);
    if (run === null) throw new SyncRunNotFoundError(runId);
    if (project.status === 'ARCHIVED') throw new ProjectArchivedError(project.code);
    const file = await this.current(run);
    const previous = await this.previousFile(run, file);
    const bytes = previous === null ? null : await this.restorer.copyOf(previous);
    const at = this.clock.now();
    const restored = await this.uow.run(async () => {
      const applied = previous === null || bytes === null ? await this.removeRows(run, file, at) : await this.restorer.reapply({ actor, file: previous, project, bytes, at, replacesFileId: previous.source === 'LEGACY' ? file.id : null });
      await this.runs.discard(run.id, at);
      await this.files.markUndone(file.id, at);
      await this.audit.record({ projectId, actorId: actor.userId, action: 'import.undone', runId: run.id, detail: { fileName: file.fileName, restoredFileId: previous?.id ?? null } });
      return applied;
    });
    await restored?.afterCommit();
    if (restored !== null) await this.events.announce(restored.write);
    const undone: SyncRun = { ...run, status: 'DISCARDED', finishedAt: at.toISOString() };
    return { run: undone, restoredFileId: previous?.id ?? null };
  }

  /** The run must be an applied import whose file is still the current one and not read again since. */
  private async current(run: SyncRun): Promise<StoredFile> {
    if (run.dryRun || !isApplied(run.status)) throw new ImportUndoNotPossibleError('Only an applied import can be undone.');
    const file = await this.files.get(run.fileId);
    if (file === null) throw new ImportUndoNotPossibleError('The file of this import no longer exists.');
    if (file.status !== 'ACTIVE') throw new ImportUndoNotPossibleError('This file is no longer the active one; a newer import replaced it.');
    if (file.lastSyncRunId !== run.id) throw new ImportUndoNotPossibleError('The file was read again after this import; undo the latest run of the file.');
    return file;
  }

  /** The file this import replaced: the one it names (legacy), else the applied run before it on another file. */
  private async previousFile(run: SyncRun, file: StoredFile): Promise<StoredFile | null> {
    if (run.projectId === null) return null;
    const previous = await this.previousOf.of(file, new Date(run.startedAt));
    if (previous === null && file.source !== 'LEGACY') await this.assertNoRetiredLegacy(run.projectId, run);
    return previous;
  }

  /** A first unified file that retired the old-format rows cannot be undone here: the old rows would stay retired. */
  private async assertNoRetiredLegacy(projectId: string, run: SyncRun): Promise<void> {
    const retired = (await this.files.ofLog(projectId, run.logType)).some((f) => f.source === 'LEGACY' && f.status === 'SUPERSEDED');
    if (retired) throw new ImportUndoNotPossibleError('This import replaced the project\'s old-format log; ask an administrator to restore it.');
  }

  /** No earlier file: the rows of the undone file go (soft-removed, as any row missing from a file). */
  private async removeRows(run: SyncRun, file: StoredFile, at: Date): Promise<null> {
    if (run.projectId === null) return null;
    await this.rows.apply({
      projectId: run.projectId,
      logType: run.logType,
      source: run.source,
      sourceFileId: file.source === 'LEGACY' ? file.id : null,
      syncRunId: run.id,
      fileId: file.id,
      sheet: '',
      records: [],
      retireLegacy: false,
      at,
    });
    return null;
  }
}
