import { LOG_TYPES, type LogType } from '../codes';
import { applyCorrections, type EffectiveRow } from '../corrections/apply';
import type { Correction } from '../corrections/types';
import { endOfMonth, monthOf, type IsoDate, type IsoMonth } from '../dates';
import { MonthNotEndedError } from '../errors';
import { evaluateRows } from '../evaluate/evaluate-rows';
import type { EvaluatedRow } from '../evaluate/types';
import { summariseKpis } from '../kpi/compute-kpis';
import { mergeKpiSummaries, mergeProgress, mergeSubcontractors, summaryBar } from '../kpi/merge';
import { summariseProgress } from '../kpi/progress';
import { summariseSubcontractors } from '../kpi/subcontractors';
import type {
  BreakdownBar,
  KpiSummary,
  MonthlyProgress,
  SubcontractorKpis,
  KpiTiles,
} from '../kpi/types';
import type { ProjectSettings } from '../project';
import type { SubmittalRowData } from '../submittal';
import { rowsAsAt } from './as-at';
import type { MonthEndSnapshot, SnapshotRow, SourceFileStamp } from './types';

export interface MonthEndSnapshotInput {
  /** Every row of the project as last applied (Excel values, both log types, all source files), with its row key. */
  readonly rows: readonly (SubmittalRowData & { readonly rowKey: string })[];
  /** The project's corrections; those in effect are applied (ADR-0010 A3). */
  readonly corrections: readonly Correction[];
  readonly settings: ProjectSettings;
  readonly logType: LogType;
  readonly month: IsoMonth;
  /** Today, to check that the month has ended. */
  readonly today: IsoDate;
  readonly sourceFiles?: readonly SourceFileStamp[];
}

/** A month can be closed only after it has ended (ADR-0010 A1). */
export function canCloseMonth(month: IsoMonth, today: IsoDate): boolean {
  return month < monthOf(today);
}

interface Frozen {
  readonly source: SubmittalRowData & { readonly rowKey: string };
  readonly effective: EffectiveRow;
  readonly evaluated: EvaluatedRow;
}

function frozenRow(f: Frozen, files: ReadonlyMap<string, SourceFileStamp>): SnapshotRow {
  const e = f.evaluated;
  return {
    rowKey: f.source.rowKey,
    row: e.row,
    revisionState: e.revisionState,
    status: e.status,
    classification: e.classification,
    overdueDays: e.overdueDays,
    corrections: f.effective.corrected,
    sourceFile: files.get(f.source.sourceFileId ?? '') ?? null,
  };
}

/** The log as it stood on the report date (`rowsAsAt`), L/S/X across the whole project, then one log type. */
function freeze(input: MonthEndSnapshotInput, reportDate: IsoDate): Frozen[] {
  const active = input.rows.filter((r) => !r.retired);
  const effective = active.map((r) => applyCorrections(r, r.rowKey, input.corrections));
  const past = rowsAsAt(effective.map((e) => e.row), reportDate);
  const present = active.flatMap((source, i) => {
    const [e, row] = [effective[i], past[i]];
    return e === undefined || row === undefined || row === null ? [] : [{ source, effective: { ...e, row } }];
  });
  const evaluated = evaluateRows(present.map((p) => p.effective.row), input.settings, reportDate);
  return present
    .map((p, i) => ({ ...p, evaluated: evaluated[i] }))
    .filter((f): f is Frozen => f.evaluated !== undefined)
    .filter((f) => f.source.logType === input.logType);
}

/**
 * Frozen month-end report for one project + log type (ADR-0010 as amended A1–A3; docs/05 §10.8): KPI summary and
 * breakdowns, subcontractor table, 12-month progress ending in the month, and a copy of every latest-revision row.
 * Report date = last day of the month, and the figures are those of that day: what the log says happened later is left
 * out (docs/05 §20), so a month closed late, or long ago, holds its own figures. Effective values (TM corrections in effect applied, Excel values kept per field);
 * retired legacy rows are left out. Computed once; the stored result is never recomputed.
 * @throws MonthNotEndedError when the month has not ended yet.
 */
export function buildMonthEndSnapshot(input: MonthEndSnapshotInput): MonthEndSnapshot {
  if (!canCloseMonth(input.month, input.today)) throw new MonthNotEndedError(input.month);
  const { settings } = input;
  const reportDate = endOfMonth(input.month);
  const frozen = freeze(input, reportDate);
  const population = frozen.map((f) => f.evaluated);
  const files = new Map((input.sourceFiles ?? []).map((f) => [f.id, f]));
  return {
    logType: input.logType,
    month: input.month,
    reportDate,
    rejectionTarget: settings.rejectionTarget,
    reviewDaysRev0: settings.reviewDaysRev0,
    reviewDaysResubmission: settings.reviewDaysResubmission,
    kpis: summariseKpis(population, settings, [settings.rejectionTarget], reportDate),
    subcontractors: summariseSubcontractors(population),
    monthlyProgress: summariseProgress(population, input.month),
    rows: frozen.filter((f) => f.evaluated.revisionState === 'L').map((f) => frozenRow(f, files)),
  };
}

/** The tiles a log of an ended month would be frozen with now (the draft an admin confirms); null while the month runs. */
export function draftTiles(input: MonthEndSnapshotInput): KpiTiles | null {
  return canCloseMonth(input.month, input.today) ? buildMonthEndSnapshot(input).kpis.tiles : null;
}

/**
 * Portfolio figures of a closed month: the sum of the project snapshots of that month, rates recomputed (ADR-0010).
 * Callers pass the snapshots of ONE log type (D40, ADR-0015: log types are never combined).
 */
export interface CombinedSnapshots {
  readonly kpis: KpiSummary;
  /** Tiles per log type present in the input (SD first), each summed over that log type's snapshots. */
  readonly byLogType: readonly {
    readonly logType: LogType;
    readonly tiles: KpiTiles;
    /** The whole log type as one 100 % bar (key = the log type code, label = the code). */
    readonly bar: BreakdownBar;
  }[];
  readonly subcontractors: readonly SubcontractorKpis[];
  readonly monthlyProgress: MonthlyProgress;
}

function mergedKpis(snapshots: readonly MonthEndSnapshot[]): KpiSummary {
  return mergeKpiSummaries(
    snapshots.map((s) => s.kpis),
    snapshots.map((s) => s.rejectionTarget),
  );
}

export function combineSnapshots(snapshots: readonly MonthEndSnapshot[]): CombinedSnapshots {
  const byLogType = LOG_TYPES.flatMap((logType) => {
    const group = snapshots.filter((s) => s.logType === logType);
    if (group.length === 0) return [];
    const kpis = mergedKpis(group);
    return [{ logType, tiles: kpis.tiles, bar: summaryBar(logType, logType, kpis) }];
  });
  return {
    kpis: mergedKpis(snapshots),
    byLogType,
    subcontractors: mergeSubcontractors(snapshots.map((s) => s.subcontractors)),
    monthlyProgress: mergeProgress(snapshots.map((s) => s.monthlyProgress)),
  };
}
