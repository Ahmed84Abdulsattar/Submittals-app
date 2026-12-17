import { Inject, Injectable } from '@nestjs/common';
import type { LogType } from '@innovo/domain';
import { canUseAgain, plainStatusOf, type PlainFileStatus } from '../domain/file-status';
import { NotPermittedError, ProjectArchivedError, SourceFileNotFoundError } from '../domain/errors';
import { FILE_CATALOG, type FileCatalog } from './file-catalog';
import { OldFormatLog, type OldFormatSet } from './old-format-log';
import { PreviousFile } from './previous-file';
import { FILE_REPOSITORY, PROJECTS_DIRECTORY, SYNC_ROWS, type Actor, type FileRepository, type ProjectsDirectory, type FileRowCounts, type StoredFile, type SyncRows } from './ports';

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
  /**
   * The old-format log this action brings back (undo / delete of the file that replaced it) or puts aside (reuse), ADR-0011
   * A4: how many submittals it has and how many files. `previousFile` / `replacedFile` is then its file.
   */
  readonly oldFormat: { readonly submittals: number; readonly files: number } | null;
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

interface Around {
  readonly previous: NamedFile | null;
  readonly replaced: NamedFile | null;
  readonly oldFormat: FileActionPreview['oldFormat'];
}
const NOTHING: Around = { previous: null, replaced: null, oldFormat: null };

const sizeOf = (log: OldFormatSet | null): FileActionPreview['oldFormat'] =>
  log === null ? null : { submittals: log.submittals, files: log.files.length };

const named = (f: NamedFile | null): NamedFile | null => (f === null ? null : { id: f.id, fileName: f.fileName });

@Injectable()
export class PreviewFileAction {
  constructor(
    @Inject(FILE_CATALOG) private readonly catalog: FileCatalog,
    @Inject(FILE_REPOSITORY) private readonly files: FileRepository,
    @Inject(PreviousFile) private readonly previousOf: PreviousFile,
    @Inject(SYNC_ROWS) private readonly rows: SyncRows,
    @Inject(PROJECTS_DIRECTORY) private readonly projects: ProjectsDirectory,
    @Inject(OldFormatLog) private readonly oldFormat: OldFormatLog,
  ) {}

  async execute(actor: Actor, fileId: string, action: FileAction): Promise<FileActionPreview> {
    if (!actor.isAdmin) throw new NotPermittedError('sync:manage');
    const entry = await this.catalog.get(fileId);
    if (entry === null) throw new SourceFileNotFoundError(fileId);
    const { file } = entry;
    const status = plainStatusOf({ status: file.status, undoneAt: entry.undoneAt });
    const inUse = status === 'IN_USE';
    const { previous, replaced, oldFormat } = action === 'reuse' ? await this.leaving(file) : inUse ? await this.comingBack(file) : NOTHING;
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
      oldFormat,
      logBecomesEmpty: inUse && action !== 'reuse' && previous === null && oldFormat === null,
      submittalsAffected: action === 'delete' ? 0 : counts === undefined ? 0 : counts.new + counts.changed + counts.unchanged,
      removesSubmittals: action === 'delete',
      removes: action === 'delete' ? await this.rows.countFile(fileId) : null,
      followsSharePoint: file.origin === 'SHAREPOINT',
    };
  }

  /** Undo, delete: the file used again, else the old-format log that was put aside. */
  private async comingBack(file: StoredFile): Promise<Around> {
    const previous = await this.previousOf.of(file);
    const old = previous === null ? await this.oldFormat.behind(file) : null;
    return { previous: previous ?? old?.files[0] ?? null, replaced: null, oldFormat: sizeOf(old) };
  }

  /** Reuse: the file it replaces, else the old-format log it puts aside. */
  private async leaving(file: StoredFile): Promise<Around> {
    if (file.projectId === null) return NOTHING;
    const other = (await this.files.activeUnified(file.projectId, file.logType)).find((f) => f.id !== file.id) ?? null;
    const old = other === null ? await this.oldFormat.inUse(file.projectId, file.logType) : null;
    return { previous: null, replaced: other ?? old?.files[0] ?? null, oldFormat: sizeOf(old) };
  }
}

function refusal(action: FileAction, status: PlainFileStatus, source: 'UNIFIED' | 'LEGACY'): string | null {
  if (action === 'undo' && status !== 'IN_USE') return 'Only the file in use can be undone.';
  if (action === 'reuse' && !canUseAgain(status)) return 'Only a replaced or undone file can be used again.';
  if (action === 'reuse' && source === 'LEGACY') return 'An old-format file cannot be used again; upload it again instead.';
  return null;
}
