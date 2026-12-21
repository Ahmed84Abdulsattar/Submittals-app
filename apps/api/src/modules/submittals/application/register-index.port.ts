import type { IsoDate, KpiDigest, LogType } from '@innovo/domain';
import type { FilterOptionValues } from '../domain/filter-options';
import type { RegisterIndexRow } from '../domain/register-index';
import type { RegisterQuery } from '../domain/register-query';

/** The register index of ADR-0029: `register_rows` and `register_logs`, written by `RegisterIndexer`, read by the register. */

/** What a log's index was built for (ADR-0029 section 2). It answers only when every part equals today's. */
export interface RegisterStamp {
  /** `log_versions.version` read after the last write of the build's transaction. */
  readonly logVersion: string;
  readonly settingsHash: string;
  readonly businessDay: IsoDate;
  readonly rulesRevision: number;
  /** ADR-0030: the `KPI_DIGEST_REVISION` the stored KPI digest was built with (0: none built). */
  readonly digestRevision: number;
  /** ADR-0030: a KPI digest is stored. */
  readonly hasKpiDigest: boolean;
}

/** A log as the stamps see it: its current version ('0': no rows ever) and the stamp of its index (null: never built). */
export interface LogStampState {
  readonly projectId: string;
  readonly logType: LogType;
  readonly version: string;
  readonly indexed: RegisterStamp | null;
}

/** An index row with the hash of its values (only rows whose hash changed are written). */
export interface HashedIndexRow {
  readonly row: RegisterIndexRow;
  readonly contentHash: string;
}

/** The `register_logs` row of a build; the store reads the log version itself, in the same statement. */
export interface RegisterLogWrite {
  readonly projectId: string;
  readonly logType: LogType;
  readonly settingsHash: string;
  readonly businessDay: IsoDate;
  readonly rulesRevision: number;
  readonly filterValues: FilterOptionValues;
  readonly rowCount: number;
  /** ADR-0030: `digestOf` of the log's live rows, unfiltered, for `businessDay`; opaque to submittals. */
  readonly kpiDigest: KpiDigest;
  readonly digestRevision: number;
}

/** A stored KPI digest of one log (ADR-0030 section 3), with the revision it was built with. */
export interface StoredKpiDigest {
  readonly projectId: string;
  readonly digestRevision: number;
  readonly digest: KpiDigest;
}

/** Which logs a register read covers: one log type of these projects (already narrowed to what the caller may see). */
export interface RegisterScope {
  readonly projectIds: readonly string[];
  readonly logType: LogType;
}

export interface RegisterIndexStore {
  /**
   * The stamp states of one log type of these projects; `null`, `null`: every log (the scan, as SYSTEM). A log with
   * neither a version nor an index has no rows: it is not listed (and is fresh).
   */
  stampsOf(projectIds: readonly string[] | null, logType: LogType | null): Promise<LogStampState[]>;
  /** `content_hash` by row id of one log. */
  hashesOf(projectId: string, logType: LogType): Promise<ReadonlyMap<string, string>>;
  upsertRows(rows: readonly HashedIndexRow[]): Promise<void>;
  deleteRows(ids: readonly string[]): Promise<void>;
  /** Upserts `register_logs`, `log_version` read from `log_versions` in the same statement. Call it last. */
  saveLog(log: RegisterLogWrite): Promise<void>;
  /** The stored option values of one log type of these projects, by project id (a log never built is absent). */
  filterValuesOf(projectIds: readonly string[], logType: LogType): Promise<ReadonlyMap<string, FilterOptionValues>>;
  /** The stored KPI digests of one log type of these projects, in their order; a log without one is left out. */
  kpiDigestsOf(projectIds: readonly string[], logType: LogType): Promise<StoredKpiDigest[]>;
}
export const REGISTER_INDEX_STORE = Symbol('REGISTER_INDEX_STORE');

export interface RegisterPageIds {
  readonly total: number;
  readonly ids: readonly string[];
}

/** The register's reads of the index: filter, sort, count and page in SQL (ADR-0029 section 4). */
export interface RegisterIndexReader {
  /** The total and the ids of one page, in order, of one snapshot. */
  page(scope: RegisterScope, query: RegisterQuery, window: { readonly skip: number; readonly take: number }): Promise<RegisterPageIds>;
  /** Every matching id in order (the export). */
  allIds(scope: RegisterScope, query: RegisterQuery): Promise<string[]>;
  /** The ids of every row that shares project, log type and Ref. key with one of `ids` (whole Refs, any state). */
  refRowIds(ids: readonly string[]): Promise<string[]>;
}
export const REGISTER_INDEX_READER = Symbol('REGISTER_INDEX_READER');
