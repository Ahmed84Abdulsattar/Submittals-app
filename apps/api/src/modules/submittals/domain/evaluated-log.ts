import type { Correction, IsoDate, LogType, ProjectSettings, SubmittalRowData } from '@innovo/domain';
import { revisionCounter, revisionKeyOf, type RevisionCounter } from './revision-count';
import type { RowView, StoredRow } from './row-model';
import { viewRows } from './row-views';

/** A row as `reporting` reads it: the Excel values and the key its corrections hang off. */
export type ReportRow = SubmittalRowData & { readonly rowKey: string };

/** Which rows a screen shows: live rows always, retired legacy and soft-removed ones on request. */
export interface RowScope {
  readonly retired: boolean;
  readonly removed: boolean;
}

/**
 * One log of a project, evaluated once for a day: every row of it (live, retired, removed), each with its corrections and
 * calculated columns. Every screen is a selection of these rows, so one copy serves them all (ADR-0020). Shared between
 * requests: never changed after it is built.
 */
export interface EvaluatedLog {
  readonly logType: LogType;
  readonly views: readonly RowView[];
  /** Every correction on its rows, in every status, oldest first. */
  readonly corrections: readonly Correction[];
  /** D39: revisions per Ref., removed rows left out. */
  readonly revisions: RevisionCounter;
  /** The live and retired rows for the reports, built on first use. */
  readonly reportRows: () => readonly ReportRow[];
}

/** The groups are evaluated apart (`viewRows`), so leaving one out never changes the others. */
export const isInScope = (row: StoredRow, scope: RowScope): boolean =>
  (row.removedAt === null && row.retiredAt === null) ||
  (scope.retired && row.retiredAt !== null) ||
  (scope.removed && row.removedAt !== null);

const REPORT_SCOPE: RowScope = { retired: true, removed: false };

export function evaluateLog(input: {
  readonly logType: LogType;
  readonly rows: readonly StoredRow[];
  readonly corrections: readonly Correction[];
  readonly settings: ProjectSettings;
  readonly today: IsoDate;
}): EvaluatedLog {
  const { logType, rows, settings, today } = input;
  const keys = new Set(rows.map((r) => r.rowKey));
  const corrections = input.corrections.filter((c) => keys.has(c.rowKey));
  let report: readonly ReportRow[] | null = null;
  return {
    logType,
    views: viewRows(rows, corrections, settings, today),
    corrections,
    revisions: revisionCounter(rows.map(revisionKeyOf)),
    reportRows: () =>
      (report ??= rows.filter((r) => isInScope(r, REPORT_SCOPE)).map((r) => ({ ...r.data, rowKey: r.rowKey }))),
  };
}
