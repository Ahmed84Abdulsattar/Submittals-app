import type { LogType, MonthEndSnapshot, Submittal, SnapshotVersion } from '@innovo/contracts';
import type {
  Correction,
  IsoDate,
  IsoMonth,
  KpiDigest,
  ProjectSettings,
  SubmittalRowData,
} from '@innovo/domain';

/**
 * Ports of `reporting` (docs/02 §3): what the use cases need from other modules and from storage. The adapters in
 * `infrastructure/` implement them (other modules only through their `index.ts`); tests use in-memory fakes.
 */

export type ProjectState = 'PENDING' | 'ACTIVE' | 'ARCHIVED';

/** A project with the settings the KPI rules need (review days, rejection target, code lists). */
export interface ReportProject {
  readonly id: string;
  readonly code: string;
  readonly name: string;
  readonly status: ProjectState;
  readonly settings: ProjectSettings;
}

export interface ProjectDirectory {
  find(projectId: string): Promise<ReportProject | null>;
  /** ACTIVE projects only (pending ones stay out of the portfolio, D7). */
  listActive(): Promise<readonly ReportProject[]>;
}

/** A stored row with its identity: Excel values, never corrected (corrections are applied by the use case). */
export type LogRow = SubmittalRowData & { readonly rowKey: string };

export interface ProjectRows {
  /** Every non-removed row of the project, both log types; retired legacy rows carry `retired: true`. */
  readonly rows: readonly LogRow[];
  readonly corrections: readonly Correction[];
}

/**
 * How rows are read: `cached` may answer from the log cache (ADR-0020); `fresh` reads them as the open transaction sees
 * them and keeps nothing. A month close reads `fresh`: the cache may hold rows newer than the close's own snapshot.
 */
export type RowRead = 'cached' | 'fresh';

export interface SubmittalReader {
  /** `logType` narrows the load to one log (D52): revision states are per log type, so the figures are the same. */
  loadProjectRows(projectId: string, logType?: LogType, read?: RowRead): Promise<ProjectRows>;
  /** `loadProjectRows` of many projects in a fixed number of reads (P1: the portfolio reads 40+ projects at once). */
  loadProjectsRows(projectIds: readonly string[], logType?: LogType): Promise<ReadonlyMap<string, ProjectRows>>;
  /** Contract rows of the live latest (L) revisions of one log type, evaluated for `asOf` (frozen into snapshots). */
  presentLatestRows(projectId: string, logType: LogType, asOf: IsoDate, read?: RowRead): Promise<readonly Submittal[]>;
  /**
   * ADR-0030: the stored KPI digest of one log type of each project (live rows, corrections applied, no filter, today),
   * kept fresh by `submittals`; in the order of `projectIds`. RegisterIndexBusy (503) when it cannot be brought up to date.
   */
  loadKpiDigests(projectIds: readonly string[], logType: LogType): Promise<ReadonlyMap<string, KpiDigest>>;
}

export interface SourceFileStamp {
  readonly id: string;
  readonly logType: LogType;
  readonly eTag: string | null;
  readonly lastSavedAt: string | null;
}

export interface SourceFileDirectory {
  /** The ACTIVE source files of a project (one per log type once synced). */
  activeFiles(projectId: string): Promise<readonly SourceFileStamp[]>;
  /** `activeFiles` of many projects in one read (P1). */
  activeFilesOf(projectIds: readonly string[]): Promise<ReadonlyMap<string, readonly SourceFileStamp[]>>;
}

export interface UserDirectory {
  names(userIds: readonly string[]): Promise<ReadonlyMap<string, string>>;
}

/** A snapshot as stored: the contract figures with the closer's id (null: frozen by the system; the name is looked up when it is read). */
export type StoredSnapshot = Omit<MonthEndSnapshot, 'closedBy'> & { readonly closedById: string | null };
export type StoredVersion = Omit<SnapshotVersion, 'closedBy'> & { readonly closedById: string | null };

export interface SnapshotKey {
  readonly projectId: string;
  readonly logType: LogType;
  readonly month: IsoMonth;
  /** Newest version when omitted. */
  readonly version?: number | undefined;
}

export interface SnapshotWrite {
  readonly snapshot: StoredSnapshot;
  readonly rows: readonly Submittal[];
}

export interface RowWindow {
  readonly skip: number;
  readonly take: number;
}

/** Append-only store of frozen months: there is no update or delete (ADR-0010). */
export interface SnapshotStore {
  /** Saves every snapshot in one transaction; a version that already exists is a MonthAlreadyClosedError. */
  saveAll(writes: readonly SnapshotWrite[]): Promise<void>;
  find(key: SnapshotKey): Promise<StoredSnapshot | null>;
  /** Versions of a project (oldest first); filtered by month and log type when given. */
  versions(projectId: string, filter: { month?: IsoMonth; logType?: LogType }): Promise<readonly StoredVersion[]>;
  /** The newest version of one month and log type of each of many projects that closed it (the portfolio snapshot). */
  newestOfMonth(projectIds: readonly string[], logType: LogType, month: IsoMonth): Promise<readonly StoredSnapshot[]>;
  /** The versions of one month of many projects, in one read (the portfolio close). */
  versionsOfMonth(projectIds: readonly string[], month: IsoMonth): Promise<readonly StoredVersion[]>;
  rows(key: SnapshotKey, window: RowWindow): Promise<{ readonly items: readonly Submittal[]; readonly total: number } | null>;
}

export const PROJECT_DIRECTORY = Symbol('REPORTING_PROJECT_DIRECTORY');
export const SUBMITTAL_READER = Symbol('REPORTING_SUBMITTAL_READER');
export const SOURCE_FILE_DIRECTORY = Symbol('REPORTING_SOURCE_FILE_DIRECTORY');
export const USER_DIRECTORY = Symbol('REPORTING_USER_DIRECTORY');
export const SNAPSHOT_STORE = Symbol('REPORTING_SNAPSHOT_STORE');
