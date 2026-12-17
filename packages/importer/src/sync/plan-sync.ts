import type { SubmittalRowData } from '@innovo/domain';
import type { ImportedRecord } from '../unified/read-log';

/** Thresholds of the safety holds (ADR-0008 A1): configuration of the deployment, never constants of the rules. */
export interface HoldThresholds {
  /** Hold when more than this share (0..1) of the live rows is missing from the file. */
  readonly manyRemoved: number;
  /** Hold when more than this share (0..1) of the rows read was skipped. */
  readonly tooManySkipped: number;
}

export interface PlanOptions {
  readonly thresholds: HoldThresholds;
  /** Live legacy rows of the same project + log type (they trigger LEGACY_SWITCH for a unified file). */
  readonly legacyLive: number;
}

export type SyncHoldCode = 'MANY_ROWS_REMOVED' | 'EMPTY_FILE_WOULD_REMOVE_ALL' | 'TOO_MANY_SKIPPED' | 'LEGACY_SWITCH';

export interface PlannedHold {
  readonly code: SyncHoldCode;
  readonly message: string;
  /** Only for LEGACY_SWITCH: how many legacy rows the confirmation retires. */
  readonly legacyRowsToRetire: number | null;
}

/** A row already stored for the project + log type (the caller's own row type may carry more). */
export interface PreviousRow {
  readonly rowKey: string;
  readonly data: SubmittalRowData;
  /** Set when the row was soft-removed by an earlier sync. */
  readonly removedAt: string | null;
}

/** The part of a parsed file the plan needs. */
export interface PlanInput {
  readonly source: 'UNIFIED' | 'LEGACY';
  readonly records: readonly ImportedRecord[];
  readonly skipped: readonly unknown[];
}

export interface PlannedChange<S extends PreviousRow> {
  readonly record: ImportedRecord;
  readonly existing: S;
}

/** What applying a parsed file would do to the stored rows. Computed without writing anything. */
export interface SyncPlan<S extends PreviousRow> {
  readonly added: ImportedRecord[];
  /** Rows whose values differ, or that come back after being soft-removed. */
  readonly changed: PlannedChange<S>[];
  readonly unchanged: PlannedChange<S>[];
  /** Live stored rows that are no longer in the file (soft-removed on apply). */
  readonly removed: S[];
  readonly holds: PlannedHold[];
}

/** JSON.stringify replacer: object keys in a fixed order (stored rows come back in schema order, imported ones in file order). */
function sortedKeys(_key: string, value: unknown): unknown {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return value;
  return Object.fromEntries(Object.entries(value).sort(([a], [b]) => a.localeCompare(b)));
}

/** Compare key: the values of a row, without where it sits in the file (a moved row is not a change). */
function contentOf(row: SubmittalRowData): string {
  return JSON.stringify({ ...row, sourceRow: null, sourceFileId: null }, sortedKeys);
}

function classify<S extends PreviousRow>(records: readonly ImportedRecord[], previous: readonly S[]) {
  const byKey = new Map(previous.map((r) => [r.rowKey, r]));
  const seen = new Set<string>();
  const added: ImportedRecord[] = [];
  const changed: PlannedChange<S>[] = [];
  const unchanged: PlannedChange<S>[] = [];
  for (const record of records) {
    seen.add(record.rowKey);
    const stored = byKey.get(record.rowKey);
    if (stored === undefined) added.push(record);
    else if (stored.removedAt !== null || contentOf(stored.data) !== contentOf(record.data)) changed.push({ record, existing: stored });
    else unchanged.push({ record, existing: stored });
  }
  const removed = previous.filter((r) => r.removedAt === null && !seen.has(r.rowKey));
  return { added, changed, unchanged, removed };
}

const share = (part: number, whole: number): number => (whole === 0 ? 0 : part / whole);

function holdsOf(parsed: PlanInput, live: number, removed: number, options: PlanOptions): PlannedHold[] {
  const holds: PlannedHold[] = [];
  const hold = (code: SyncHoldCode, message: string, legacyRowsToRetire: number | null = null): void => {
    holds.push({ code, message, legacyRowsToRetire });
  };
  if (parsed.records.length === 0 && live > 0) {
    hold('EMPTY_FILE_WOULD_REMOVE_ALL', `The file has no rows, but the project has ${live}. Applying it would remove them all.`);
  } else if (share(removed, live) > options.thresholds.manyRemoved) {
    hold('MANY_ROWS_REMOVED', `${removed} of ${live} rows are no longer in the file.`);
  }
  const rowsRead = parsed.records.length + parsed.skipped.length;
  if (share(parsed.skipped.length, rowsRead) > options.thresholds.tooManySkipped) {
    hold('TOO_MANY_SKIPPED', `${parsed.skipped.length} of ${rowsRead} rows were skipped.`);
  }
  if (parsed.source === 'UNIFIED' && options.legacyLive > 0) {
    hold(
      'LEGACY_SWITCH',
      `This is the first file in the current template for this log. Confirming it puts the ${options.legacyLive} rows of the old-format log aside; they stay as history.`,
      options.legacyLive,
    );
  }
  return holds;
}

/** Diffs a parsed file against the rows it replaces (`previousRows`) and finds the holds that need a user decision. */
export function planSync<S extends PreviousRow>(previousRows: readonly S[], parsed: PlanInput, options: PlanOptions): SyncPlan<S> {
  const diff = classify(parsed.records, previousRows);
  const live = previousRows.filter((r) => r.removedAt === null).length;
  return { ...diff, holds: holdsOf(parsed, live, diff.removed.length, options) };
}
