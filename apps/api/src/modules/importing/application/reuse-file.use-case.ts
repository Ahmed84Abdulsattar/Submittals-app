import { Inject, Injectable } from '@nestjs/common';
import { CLOCK, type Clock } from '../../../platform/clock';
import { canUseAgain, plainStatusOf } from '../domain/file-status';
import { FileActionNotAllowedError, ProjectArchivedError, NotPermittedError, ProjectNotFoundError, SourceFileNotFoundError } from '../domain/errors';
import { FILE_CATALOG, type FileCatalog } from './file-catalog';
import { FILE_REPOSITORY, IMPORT_AUDIT, IMPORT_UNIT_OF_WORK, PROJECTS_DIRECTORY, type Actor, type FileRepository, type ImportAudit, type ProjectsDirectory, type UnitOfWork } from './ports';
import { OldFormatLog } from './old-format-log';
import { FileRestorer } from './restore-file';
import { RunEvents } from './run-events';

/**
 * D32 "Use this file again": a Replaced or Undone file becomes the file in use. It is read again from its kept copy and
 * applied like any import (its submittals come back, the file in use becomes Replaced; an old-format log in use is put aside
 * again, ADR-0011 A4). One transaction, audited.
 */
@Injectable()
export class ReuseFile {
  constructor(
    @Inject(CLOCK) private readonly clock: Clock,
    @Inject(PROJECTS_DIRECTORY) private readonly projects: ProjectsDirectory,
    @Inject(FILE_REPOSITORY) private readonly files: FileRepository,
    @Inject(FILE_CATALOG) private readonly catalog: FileCatalog,
    @Inject(IMPORT_UNIT_OF_WORK) private readonly uow: UnitOfWork,
    @Inject(FileRestorer) private readonly restorer: FileRestorer,
    @Inject(IMPORT_AUDIT) private readonly audit: ImportAudit,
    @Inject(RunEvents) private readonly events: RunEvents,
    @Inject(OldFormatLog) private readonly oldFormat: OldFormatLog,
  ) {}

  /** Returns the id of the file that was in use before (it is Replaced now), or null. */
  async execute(actor: Actor, fileId: string): Promise<{ readonly replacedFileId: string | null }> {
    if (!actor.isAdmin) throw new NotPermittedError('sync:manage');
    const entry = await this.catalog.get(fileId);
    if (entry === null) throw new SourceFileNotFoundError(fileId);
    const { file } = entry;
    if (!canUseAgain(plainStatusOf({ status: file.status, undoneAt: entry.undoneAt }))) {
      throw new FileActionNotAllowedError('Only a replaced or undone file can be used again.');
    }
    if (file.source === 'LEGACY') throw new FileActionNotAllowedError('An old-format file cannot be used again; upload it again instead.');
    const project = file.projectId === null ? null : await this.projects.findById(file.projectId);
    if (project === null) throw new ProjectNotFoundError(file.projectId ?? fileId);
    if (project.status === 'ARCHIVED') throw new ProjectArchivedError(project.code);
    const inUse = (await this.files.activeUnified(project.id, file.logType)).find((f) => f.id !== file.id) ?? null;
    const oldLog = await this.oldFormat.inUse(project.id, file.logType);
    const replaced = inUse ?? oldLog?.files[0] ?? null;
    const bytes = await this.restorer.copyOf(file);
    const at = this.clock.now();
    const applied = await this.uow.run(async () => {
      const result = await this.restorer.reapply({ actor, file, project, bytes, replacesFileId: null, at });
      await this.audit.record({ projectId: project.id, actorId: actor.userId, action: 'import.reused', runId: file.id, detail: { fileName: file.fileName, replacedFileName: replaced?.fileName ?? null } });
      if (oldLog !== null) {
        await this.audit.record({ projectId: project.id, actorId: actor.userId, action: 'legacy.switched', runId: result.write.id, detail: { logType: file.logType, legacyRowsRetired: oldLog.rows } });
      }
      return result;
    });
    await applied.afterCommit();
    await this.events.announce(applied.write);
    return { replacedFileId: replaced?.id ?? null };
  }
}
