import type { ImportedRecord } from '../unified/read-log';
import { diffRows, type PreviousRow, type RowPair } from './diff-rows';

export type { PreviousRow } from './diff-rows';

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

/** The part of a parsed file the plan needs. */
export interface PlanInput {
  readonly source: 'UNIFIED' | 'LEGACY';
  readonly records: readonly ImportedRecord[];
  readonly skipped: readonly unknown[];
}

export type PlannedChange<S extends PreviousRow> = RowPair<S, ImportedRecord>;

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
  const diff = diffRows(parsed.records, previousRows);
  const live = previousRows.filter((r) => r.removedAt === null).length;
  return { ...diff, holds: holdsOf(parsed, live, diff.removed.length, options) };
}
