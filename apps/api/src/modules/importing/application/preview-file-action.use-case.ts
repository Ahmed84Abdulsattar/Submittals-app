import { Inject, Injectable } from '@nestjs/common';
import type { LogType } from '@innovo/domain';
import { canUseAgain, plainStatusOf, type PlainFileStatus } from '../domain/file-status';
import { NotPermittedError, ProjectArchivedError, SourceFileNotFoundError } from '../domain/errors';
import { FILE_CATALOG, type FileCatalog } from './file-catalog';
import { PreviousFile } from './previous-file';
import { FILE_REPOSITORY, PROJECTS_DIRECTORY, SYNC_ROWS, type Actor, type FileRepository, type ProjectsDirectory, type FileRowCounts, type SyncRows } from './ports';

export type FileAction = 'undo' | 'reuse' | 'delete';

interface NamedFile {
  readonly id: string;
  readonly fileName: string;
}

/**
 * The exact consequence of an action, for the confirm dialog: which file is used again, which one is replaced, or that the
 * project will have no submittals for the log. Reads only; nothing changes.
 */
export interface FileActionPreview {
  readonly action: FileAction;
  readonly fileId: string;
  readonly fileName: string;
  readonly projectCode: string | null;
  readonly logType: LogType;
  readonly allowed: boolean;
  /** Why it is not allowed. */
  readonly reason: string | null;
  /** Undo / delete of the file in use: the file that is used again. */
  readonly previousFile: NamedFile | null;
  /** Reuse: the file in use now, which becomes Replaced. */
  readonly replacedFile: NamedFile | null;
  /** Undo / delete of the file in use with no previous file: no submittals for this log until a file is uploaded. */
  readonly logBecomesEmpty: boolean;
  /** Submittals that leave (undo, delete) or come back (reuse): what the file's newest import held. */
  readonly submittalsAffected: number;
  /** Delete: the file's submittals are removed for good. */
  readonly removesSubmittals: boolean;
  /** Delete: exactly what goes with the file (submittals, corrections, comments, attachment records). */
  readonly removes: FileRowCounts | null;
  /** A SharePoint file is read again at the next sync while it stays in the folder. */
  readonly followsSharePoint: boolean;
}

const named = (f: NamedFile | null): NamedFile | null => (f === null ? null : { id: f.id, fileName: f.fileName });

@Injectable()
export class PreviewFileAction {
  constructor(
    @Inject(FILE_CATALOG) private readonly catalog: FileCatalog,
    @Inject(FILE_REPOSITORY) private readonly files: FileRepository,
    @Inject(PreviousFile) private readonly previousOf: PreviousFile,
    @Inject(SYNC_ROWS) private readonly rows: SyncRows,
    @Inject(PROJECTS_DIRECTORY) private readonly projects: ProjectsDirectory,
  ) {}

  async execute(actor: Actor, fileId: string, action: FileAction): Promise<FileActionPreview> {
    if (!actor.isAdmin) throw new NotPermittedError('sync:manage');
    const entry = await this.catalog.get(fileId);
    if (entry === null) throw new SourceFileNotFoundError(fileId);
    const { file } = entry;
    const status = plainStatusOf({ status: file.status, undoneAt: entry.undoneAt });
    const inUse = status === 'IN_USE';
    const previous = inUse && action !== 'reuse' ? await this.previousOf.of(file) : null;
    const replaced = action === 'reuse' && file.projectId !== null ? await this.inUseOther(file.projectId, file.logType, file.id) : null;
    const project = file.projectId === null ? null : await this.projects.findById(file.projectId);
    const archived = project?.status === 'ARCHIVED' && (action !== 'delete' || inUse);
    const reason = archived ? new ProjectArchivedError(project.code).message : refusal(action, status, file.source);
    const counts = entry.lastRun?.counts;
    return {
      action,
      fileId,
      fileName: file.fileName,
      projectCode: entry.projectCode,
      logType: file.logType,
      allowed: reason === null,
      reason,
      previousFile: named(previous),
      replacedFile: named(replaced),
      logBecomesEmpty: inUse && action !== 'reuse' && previous === null,
      submittalsAffected: action === 'delete' ? 0 : counts === undefined ? 0 : counts.new + counts.changed + counts.unchanged,
      removesSubmittals: action === 'delete',
      removes: action === 'delete' ? await this.rows.countFile(fileId) : null,
      followsSharePoint: file.origin === 'SHAREPOINT',
    };
  }

  private async inUseOther(projectId: string, logType: LogType, exceptId: string): Promise<NamedFile | null> {
    return (await this.files.activeUnified(projectId, logType)).find((f) => f.id !== exceptId) ?? null;
  }
}

function refusal(action: FileAction, status: PlainFileStatus, source: 'UNIFIED' | 'LEGACY'): string | null {
  if (action === 'undo' && status !== 'IN_USE') return 'Only the file in use can be undone.';
  if (action === 'reuse' && !canUseAgain(status)) return 'Only a replaced or undone file can be used again.';
  if (action === 'reuse' && source === 'LEGACY') return 'An old-format file cannot be used again; upload it again instead.';
  return null;
}
