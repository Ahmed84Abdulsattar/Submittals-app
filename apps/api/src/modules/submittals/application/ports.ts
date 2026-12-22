import type {
  Correction,
  CorrectionStatus,
  FieldValue,
  LogType,
  ProjectSettings,
  RowSource,
} from '@innovo/domain';
import type { JsonObject } from '../../../platform/events';
import type { ReadModel, RowIdentity, StoredRow } from '../domain/row-model';
import type { FileRecord } from '../domain/sync-plan';

/** Ports of `submittals` (CONTRIBUTING.md section 4.1): use cases depend on these, infrastructure implements them. */

export interface UserRef {
  readonly id: string;
  readonly name: string;
}

/** A project and its settings as the rules need them (provided by `projects`). */
export interface ProjectContext {
  readonly id: string;
  readonly code: string;
  readonly name: string;
  readonly settings: ProjectSettings;
}

export interface ProjectSettingsReader {
  /** Null when the project does not exist. */
  get(projectId: string): Promise<ProjectContext | null>;
  /** The projects of `ids` that exist, in one batched read (P1: the portfolio reads 40+ projects at once). */
  getMany(projectIds: readonly string[]): Promise<ProjectContext[]>;
}
export const PROJECT_SETTINGS_READER = Symbol('PROJECT_SETTINGS_READER');

/**
 * The per project + log lock of the sync (ADR-0012, risk R-DB1 (database testing C1/C2), the database's `lockLog`, scope `<projectId>:<logType>`), held until the transaction ends. Take it BEFORE
 * reading or writing any row or correction of the log, so the order is always: this lock, then row locks.
 */
export interface LogLock {
  /** Waits for the lock (the sync itself; re-entrant inside the sync's transaction). */
  acquire(projectId: string, logType: LogType): Promise<void>;
  /**
   * Waits a bounded time (a correction must not hang behind a long sync). False when the wait ran out: the transaction
   * is then aborted and the caller must throw (rolls it back).
   */
  acquireWithin(projectId: string, logType: LogType): Promise<boolean>;
}
export const LOG_LOCK = Symbol('LOG_LOCK');

/** What to load of a project: live rows always, plus retired legacy and/or soft-removed rows on request. */
export interface LoadScope {
  readonly retired: boolean;
  readonly removed: boolean;
  readonly logType?: LogType;
}

/** `cached`: the log cache may answer (ADR-0020); `fresh`: as the open transaction sees the rows, nothing kept. */
export type RowRead = 'cached' | 'fresh';

export interface ReadModelUpdate {
  readonly id: string;
  readonly model: ReadModel;
}

/** Reads of the log rows. Values are the Excel values; corrections are a separate layer (ADR-0012). */
export interface RowRepository {
  /** The rows of projects in one statement (P1), each project's rows by Ref., then revision. */
  loadProjectsRows(projectIds: readonly string[], scope: LoadScope): Promise<StoredRow[]>;
  /** Every revision of one Submittal Ref. (any state), whatever the case of the Ref. */
  loadRefRows(projectId: string, logType: LogType, submittalRef: string): Promise<StoredRow[]>;
  /** The rows of these ids that exist (any project the caller may see, any state), in no particular order. */
  loadByIds(rowIds: readonly string[]): Promise<StoredRow[]>;
  findById(projectId: string, rowId: string): Promise<StoredRow | null>;
  updateReadModels(updates: readonly ReadModelUpdate[]): Promise<void>;
  /** Counts the latest rows of the log again, from the rows as written (the figures of the project list). */
  refreshLogKpis(projectId: string, logType: LogType): Promise<void>;
  /** Replaces the denormalised copy of the corrections in effect on the row (kept in the same transaction). */
  setOverrides(rowId: string, overrides: Readonly<Record<string, FieldValue>>): Promise<void>;
  /** The same for many rows in one write (a sync reconciling the corrections of the rows it changed). */
  setOverridesMany(rows: readonly RowOverrides[]): Promise<void>;
}

export interface RowOverrides {
  readonly rowId: string;
  readonly overrides: Readonly<Record<string, FieldValue>>;
}
export const ROW_REPOSITORY = Symbol('ROW_REPOSITORY');

/** Version of a log by `<projectId>:<logType>`; only logs the caller may see. */
export type LogVersions = ReadonlyMap<string, string>;

/** ADR-0020: a number per log that changes with every write to its rows or corrections and is never used twice. */
export interface LogVersionReader {
  versionsOf(projectIds: readonly string[]): Promise<LogVersions>;
}
export const LOG_VERSION_READER = Symbol('LOG_VERSION_READER');

/** The stored rows a sync compares a file against: one log type of a project and one source (a legacy file alone). */
export interface SyncScope {
  readonly projectId: string;
  readonly logType: LogType;
  readonly source: RowSource;
  /** Legacy files are scoped to their file. */
  readonly sourceFileId?: string | undefined;
}

export interface RowWrite {
  readonly record: FileRecord;
  readonly sourceFileId: string;
  readonly syncRunId: string;
}

/** The old-format rows one switch to the current template retired (ADR-0011). */
export interface RetiredSet {
  /** The run whose confirmation retired them. */
  readonly syncRunId: string;
  readonly rows: number;
  /** The latest revisions among them (what the dashboard counted). */
  readonly submittals: number;
  readonly sourceFileIds: readonly string[];
}

/** Writes of the log rows done by a sync (ADR-0007 section 7). */
export interface LogRowWriter {
  /** Live and soft-removed rows of the scope (not retired ones), with their ids. */
  loadScope(scope: SyncScope): Promise<StoredRow[]>;
  /** New rows. */
  insert(projectId: string, writes: readonly RowWrite[]): Promise<void>;
  /** Replaces the Excel values of existing rows and clears a soft removal (the row came back). */
  update(writes: readonly (RowWrite & { readonly rowId: string })[]): Promise<void>;
  /** Moves a row inside its file or refreshes its warnings: values did not change. */
  touch(writes: readonly (RowWrite & { readonly rowId: string })[]): Promise<void>;
  softRemove(rowIds: readonly string[], syncRunId: string, at: Date): Promise<void>;
  /** Retires the live legacy rows of a project + log type; returns how many (ADR-0011). */
  retireLegacy(projectId: string, logType: LogType, syncRunId: string, at: Date): Promise<number>;
  /** The old-format rows the newest switch of a project + log retired; null when nothing is retired. */
  lastRetired(projectId: string, logType: LogType): Promise<RetiredSet | null>;
  /** The inverse of `retireLegacy`: the rows that run retired are live again, as they were; returns how many (ADR-0011 A4). */
  restoreRetired(projectId: string, logType: LogType, syncRunId: string): Promise<number>;
  /**
   * D32: deletes for good every row that points at a file, with the corrections, comments and attachment records on
   * them (the stored blobs may stay). Returns the project + log types whose rows changed.
   */
  /** What a purge of the file would remove: its rows and the corrections, comments and attachment records on them. */
  countByFile(fileId: string): Promise<{ readonly submittals: number; readonly corrections: number; readonly comments: number; readonly attachments: number }>;
  purgeByFile(fileId: string): Promise<readonly { readonly projectId: string; readonly logType: LogType; readonly rows: number }[]>;
}
export const LOG_ROW_WRITER = Symbol('LOG_ROW_WRITER');

/** A correction with what the API shows about it (the domain `Correction` plus the row and people around it). */
export interface CorrectionRecord {
  readonly correction: Correction;
  readonly projectId: string;
  readonly submittalId: string;
  readonly identity: RowIdentity;
  /** Where the row sits in the Excel file in use; null when the row is no longer in it. */
  readonly sheet: string | null;
  readonly rowNumber: number | null;
  readonly createdBy: UserRef;
  readonly resolutionReason: string | null;
  readonly resolvedBy: UserRef | null;
  readonly resolvedAt: string | null;
}

export interface CorrectionFilter {
  readonly submittalId?: string | undefined;
  readonly status?: readonly CorrectionStatus[] | undefined;
  readonly logType?: LogType | undefined;
  readonly field?: string | undefined;
}

export interface NewCorrection {
  readonly correction: Correction;
  readonly projectId: string;
  readonly submittalId: string;
}

/** A status change of a stored correction (corrections are never deleted, ADR-0012). */
export interface CorrectionChange {
  readonly correction: Correction;
  readonly resolutionReason: string | null;
  readonly resolvedById: string | null;
  /** Null keeps the stored value. */
  readonly resolvedAt: string | null;
}

export interface CorrectionRepository {
  /** Corrections in effect (ACTIVE, CONFLICT) of a project, optionally only those of the given row keys. */
  inEffect(projectId: string, rowKeys?: readonly string[]): Promise<CorrectionRecord[]>;
  inEffectForRow(rowId: string): Promise<Correction[]>;
  /** The corrections in effect on these rows, oldest first, by project id (a page of the register, ADR-0029). */
  inEffectForRows(rowIds: readonly string[]): Promise<Map<string, Correction[]>>;
  /** Every correction of the projects in every status, oldest first, in one statement (P1). */
  allOfProjects(projectIds: readonly string[]): Promise<Map<string, Correction[]>>;
  find(projectId: string, correctionId: string): Promise<CorrectionRecord | null>;
  /** Newest first, across the given projects; without a window every match (an export). */
  list(
    projectIds: readonly string[],
    filter: CorrectionFilter,
    window?: { readonly skip: number; readonly take: number },
  ): Promise<{ items: CorrectionRecord[]; total: number }>;
  insert(correction: NewCorrection): Promise<void>;
  save(change: CorrectionChange): Promise<void>;
}
export const CORRECTION_REPOSITORY = Symbol('CORRECTION_REPOSITORY');

export interface AuditEntry {
  readonly projectId: string;
  /** Null for a change made by the system (a sync reconciling a correction). */
  readonly actorId: string | null;
  /** e.g. `correction.created`, `correction.withdrawn`, `correction.resolved`, `correction.reconciled`, `comment.created`. */
  readonly action: string;
  readonly entityType: 'correction' | 'comment';
  readonly entityId: string;
  readonly before: JsonObject | null;
  readonly after: JsonObject | null;
  readonly reason: string | null;
}

export interface CommentRecord {
  readonly id: string;
  readonly submittalId: string;
  readonly author: UserRef;
  readonly body: string;
  readonly createdAt: Date;
}

/** Which comments of a row to read, counted back from the newest: skip the latest `skip`, take the `take` before them. */
export interface CommentWindow {
  readonly skip: number;
  readonly take: number;
}
export interface CommentList {
  readonly items: CommentRecord[];
  readonly total: number;
}
export interface CommentRepository {
  /** The window's comments, oldest to newest, with the number of comments on the row: a long thread is never loaded whole. */
  list(projectId: string, submittalId: string, window: CommentWindow): Promise<CommentList>;
  insert(input: {
    readonly projectId: string;
    readonly submittalId: string;
    readonly authorId: string;
    readonly body: string;
  }): Promise<CommentRecord>;
}
export const COMMENT_REPOSITORY = Symbol('COMMENT_REPOSITORY');
