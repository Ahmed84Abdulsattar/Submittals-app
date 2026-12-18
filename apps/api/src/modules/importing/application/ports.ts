import type {
  RowWarning,
  RowWarningListQuery,
  SkippedRow,
  SkippedRowListQuery,
  SourceFileRef,
  SyncCounts,
  SyncHold,
  SyncRun,
  SyncRunListQuery,
} from '@innovo/contracts';
import type { DashboardFigures, LogType, RowSource, SubmittalRowData } from '@innovo/domain';
import type { AcceptedRecord, FileWarning, ProjectHeader, ReferenceLists } from '@innovo/importer';
import type { FileOutcomeStatus, RunStatus } from '../domain/run-status';
import type { Page, SharePointItem, Window } from './ports-support';
import type { ReviewRowWrite } from './review-ports';

/** Ports of `importing` (CONTRIBUTING.md section 4.1): use cases depend on these, infrastructure implements them. */

/** Who asks. `userId` null = the system (the scheduled SharePoint sync). */
export interface Actor {
  readonly userId: string | null;
  readonly isAdmin: boolean;
  readonly permissions: ReadonlySet<string>;
}

export const SYSTEM_ACTOR: Actor = { userId: null, isAdmin: true, permissions: new Set() };

export type ProjectStatus = 'PENDING' | 'ACTIVE' | 'ARCHIVED';

export interface ProjectRef {
  readonly id: string;
  readonly code: string;
  readonly status: ProjectStatus;
}

export interface NewProjectFromFile extends Pick<ImportedProjectPatch, 'header' | 'lists' | 'templateVersion'> {
  readonly code: string;
  readonly fromSharePoint: boolean;
}

/** What `importing` needs from `projects` (adapter over projects/index.ts). */
export interface ProjectsDirectory {
  findByCode(code: string): Promise<ProjectRef | null>;
  findById(projectId: string): Promise<ProjectRef | null>;
  /** An unknown Project Code: ACTIVE at once from SharePoint, PENDING from an upload; no members. Idempotent per code. */
  registerFromFile(input: NewProjectFromFile): Promise<ProjectRef>;
  /** A log was read from SharePoint: a PENDING project becomes ACTIVE, any other status stays. */
  activateFromSharePoint(projectId: string): Promise<void>;
  /**
   * The project a file names (D30): found case-insensitively, else created: ACTIVE for an admin, PENDING otherwise.
   * The code is validated (the template placeholder is refused).
   */
  ensureFromFile(input: { readonly code: string; readonly name: string | null; readonly actor: Actor }): Promise<{ readonly project: ProjectRef; readonly created: boolean }>;
  /** After a unified file was applied: header cells, review days, Lists, last synced time. */
  applyImported(projectId: string, patch: ImportedProjectPatch): Promise<void>;
  /** The name the file shows, given to a project still named by its code (a name set by an admin is kept). */
  nameFromFile(projectId: string, name: string): Promise<void>;
}
export const PROJECTS_DIRECTORY = Symbol('PROJECTS_DIRECTORY');

export interface ImportedProjectPatch {
  readonly header: ProjectHeader | null;
  readonly lists: ReferenceLists | null;
  readonly templateVersion: string | null;
  readonly at: Date;
}

/** Whether a user may reach a project (admins any; others ACTIVE projects they belong to). */
export interface ProjectVisibility {
  canSee(actor: Actor, projectId: string): Promise<boolean>;
}
export const PROJECT_VISIBILITY = Symbol('PROJECT_VISIBILITY');

export interface PlanScope {
  readonly projectId: string;
  readonly logType: LogType;
  readonly source: RowSource;
  /** Legacy: the file whose rows are replaced (null = none, a first upload). */
  readonly sourceFileId: string | null;
}

export interface StoredPlanRow {
  readonly rowKey: string;
  readonly data: SubmittalRowData;
  readonly removedAt: string | null;
}

export interface ApplyRowsInput extends PlanScope {
  readonly syncRunId: string;
  /** Id of the file that carries the records (it already exists in this transaction). */
  readonly fileId: string;
  readonly sheet: string;
  /** Every record of the file (accepted review rows included, flagged with what they miss). */
  readonly records: readonly AcceptedRecord[];
  readonly retireLegacy: boolean;
  readonly at: Date;
}

/** A correction that newly went to CONFLICT in this sync (what the row warning shows). */
export interface ConflictDetail {
  readonly field: string;
  readonly rowKey: string | null;
  /** Excel row of the record, when known. */
  readonly row: number | null;
  readonly excelOld: string | number | null;
  readonly excelNew: string | number | null;
  readonly correctionValue: string | number | null;
}

export interface ApplyRowsResult {
  readonly retiredLegacyRows: number;
  readonly correctionsResolved: number;
  readonly correctionsInConflict: number;
  readonly conflicts: readonly ConflictDetail[];
  /** Publishes the correction events; call it after the transaction committed. */
  afterCommit(): Promise<void>;
}

export interface FileRowCounts {
  readonly submittals: number;
  readonly corrections: number;
  readonly comments: number;
  readonly attachments: number;
}

export interface OldFormatCounts {
  readonly rows: number;
  readonly submittals: number;
}

export interface RetiredLegacy extends OldFormatCounts {
  /** The run whose confirmation put them aside. */
  readonly syncRunId: string;
  readonly sourceFileIds: readonly string[];
}

/** What `importing` needs from `submittals`: the stored rows to compare with, and the write of a file (adapter). */
export interface SyncRows {
  loadForPlan(scope: PlanScope): Promise<readonly StoredPlanRow[]>;
  /** The old-format data the project + log runs on now: every revision (rows) and the latest ones (submittals). */
  countLiveLegacy(projectId: string, logType: LogType): Promise<OldFormatCounts>;
  /** The old-format rows the newest switch of the log put aside (ADR-0011 A4); null when there are none. */
  lastRetiredLegacy(projectId: string, logType: LogType): Promise<RetiredLegacy | null>;
  /** Undoes a switch: the rows that run put aside are live again, as they were; returns how many. */
  restoreLegacy(projectId: string, logType: LogType, syncRunId: string): Promise<number>;
  apply(input: ApplyRowsInput): Promise<ApplyRowsResult>;
  /** D32: removes every row that points at a file for good (corrections and comments on them too); returns how many rows. */
  purgeFile(fileId: string): Promise<number>;
  /** What purging the file would remove (the delete preview). */
  countFile(fileId: string): Promise<FileRowCounts>;
}
export const SYNC_ROWS = Symbol('SYNC_ROWS');

export type FileOrigin = 'SHAREPOINT' | 'UPLOAD' | 'LEGACY_UPLOAD';

export interface StoredFile {
  readonly id: string;
  readonly projectId: string | null;
  readonly logType: LogType;
  readonly source: RowSource;
  readonly origin: FileOrigin;
  readonly sharepointItemId: string | null;
  readonly eTag: string | null;
  readonly path: string;
  readonly fileName: string;
  /** ISO 8601 UTC: the file's last-saved time. */
  readonly lastModifiedAt: string;
  readonly sha256: string | null;
  /** Reference of the kept copy of the bytes (SourceFilesPort.download understands it). */
  readonly storageKey: string | null;
  readonly profileId: string | null;
  readonly status: 'PENDING' | 'ACTIVE' | 'REJECTED' | 'SUPERSEDED' | 'MISSING';
  readonly lastSyncRunId: string | null;
  readonly replacesFileId: string | null;
}

export interface FileWrite {
  readonly id: string;
  readonly projectId: string | null;
  readonly logType: LogType;
  readonly source: RowSource;
  readonly origin: FileOrigin;
  readonly sharepointItemId: string | null;
  readonly eTag: string | null;
  readonly path: string;
  readonly fileName: string;
  readonly lastModifiedAt: Date;
  /** Both null for a SharePoint version that was never downloaded (too large, or the download failed). */
  readonly sizeBytes: number | null;
  readonly sha256: string | null;
  readonly storageKey: string | null;
  readonly templateVersion: string | null;
  readonly profileId: string | null;
  readonly status: FileOutcomeStatus;
  readonly lastSyncRunId: string;
  readonly replacesFileId: string | null;
  /** ADR-0027: the Excel's own totals and the app's for this file; null for an old-format or refused file. */
  readonly dashboardFigures: DashboardFigures | null;
  readonly createdBy: string | null;
}

export interface WarningWrite {
  readonly rowNumber: number;
  readonly code: RowWarning['code'];
  readonly field: string | null;
  readonly message: string;
  readonly details: RowWarning['details'];
}

export interface SkippedWrite {
  /** Sheet of the file the row is on. */
  readonly sheet: string;
  readonly rowNumber: number;
  readonly ref: string | null;
  readonly reason: SkippedRow['reason'];
  readonly fields: readonly string[];
}

export interface RunWrite {
  readonly id: string;
  readonly fileId: string;
  readonly projectId: string | null;
  readonly logType: LogType;
  readonly source: RowSource;
  readonly trigger: SyncRun['trigger'];
  readonly dryRun: boolean;
  readonly status: RunStatus;
  readonly startedAt: Date;
  readonly finishedAt: Date;
  readonly fileETag: string | null;
  readonly fileLastModifiedAt: Date;
  readonly templateVersion: string | null;
  readonly counts: SyncCounts;
  readonly rejectReason: SyncRun['rejectReason'];
  readonly fileWarnings: readonly FileWarning[];
  readonly createdProject: boolean;
  readonly createdBy: string | null;
  readonly holds: readonly SyncHold[];
  /** What the holds' decision is (PENDING while the run waits). */
  readonly holdDecision: 'PENDING' | 'CONFIRMED' | 'REJECTED';
  readonly warnings: readonly WarningWrite[];
  readonly skipped: readonly SkippedWrite[];
  /** D33: rows held for review with their decisions. Replaces the file's earlier ones; not kept for a dry run. */
  readonly review?: readonly ReviewRowWrite[];
}

/** Source files (importing owns the table). */
export interface FileRepository {
  /** Insert or replace (by id). */
  save(file: FileWrite): Promise<void>;
  setStatus(fileIds: readonly string[], status: 'ACTIVE' | 'SUPERSEDED' | 'REJECTED'): Promise<void>;
  /** An admin undid the import of the file: REJECTED, with the time (Undone in the Files list). */
  markUndone(fileId: string, at: Date): Promise<void>;
  get(fileId: string): Promise<StoredFile | null>;
  /** The ACTIVE file whose bytes are exactly these (idempotent upload: the same file again changes nothing). */
  findActiveBySha(source: RowSource, sha256: string): Promise<StoredFile | null>;
  /** A SharePoint file version already read (same item and eTag). */
  findSharePointVersion(itemId: string, eTag: string): Promise<StoredFile | null>;
  /** The newest file read from the item, of any version, with its project; null when none ever reached a project. */
  newestOfItem(itemId: string): Promise<StoredFile | null>;
  /** The items left their watched folder (deleted, moved, renamed): noted once on every version read from them. */
  markGone(itemIds: readonly string[], at: Date): Promise<void>;
  /** The item is in its folder (again). */
  markFound(itemId: string): Promise<void>;
  /** The same bytes now sit in the folder as another item (a new copy): the stored file follows that one. */
  followItem(fileId: string, item: SharePointItem): Promise<void>;
  /** Files of a project + log by status/source, e.g. the ACTIVE unified one, the legacy ones. */
  ofLog(projectId: string, logType: LogType): Promise<StoredFile[]>;
  /** Active unified files of the project (re-read by a manual sync); every log when `logType` is null. */
  activeUnified(projectId: string, logType: LogType | null): Promise<StoredFile[]>;
  /** `activeUnified(id, null)` of many projects in one statement (P1: the portfolio reads 40+ projects at once). */
  activeUnifiedOf(projectIds: readonly string[]): Promise<StoredFile[]>;
  list(projectId: string): Promise<SourceFileRef[]>;
  /** Deletes the file with its runs, holds, warnings and skipped rows. False when rows still point at it (kept as history). */
  deleteWithRuns(fileId: string): Promise<boolean>;
}
export const FILE_REPOSITORY = Symbol('FILE_REPOSITORY');

/** Sync runs, their holds, row warnings and skipped rows. */
export interface RunRepository {
  /** Insert or replace the run (by id) with its holds, warnings and skipped rows. */
  save(run: RunWrite): Promise<void>;
  /** A held run is refused by a user: DISCARDED, its holds REJECTED, its file REJECTED. */
  discard(runId: string, at: Date): Promise<void>;
  find(projectId: string, runId: string): Promise<SyncRun | null>;
  findAny(runId: string): Promise<SyncRun | null>;
  list(projectId: string, query: SyncRunListQuery, window: Window): Promise<Page<SyncRun>>;
  listWarnings(projectId: string, query: RowWarningListQuery, window: Window): Promise<Page<RowWarning>>;
  listSkipped(runId: string, query: SkippedRowListQuery, window: Window): Promise<Page<SkippedRow>>;
  /** A newer version discards the held runs of the same project + log + source (ADR-0008 A1). */
  discardHeld(projectId: string, logType: LogType, source: RowSource, exceptRunId: string, at: Date): Promise<number>;
  /** The newest applied (not dry) run of this log before `before`, on another file: what an undo goes back to. */
  previousApplied(projectId: string, logType: LogType, source: RowSource, before: Date, exceptFileId: string): Promise<SyncRun | null>;
}
export const RUN_REPOSITORY = Symbol('RUN_REPOSITORY');

export * from './ports-support';
