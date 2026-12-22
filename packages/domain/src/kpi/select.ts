import type { IsoDate } from '../dates';
import { evaluateRows } from '../evaluate/evaluate-rows';
import { matchesFilter } from '../evaluate/filter';
import type { EvaluatedRow, KpiFilter } from '../evaluate/types';
import type { ProjectSettings } from '../project';
import type { SubmittalRowData } from '../submittal';

/** The rows of one project (effective values: corrections applied) with that project's settings. */
export interface ProjectRows {
  readonly rows: readonly SubmittalRowData[];
  readonly settings: ProjectSettings;
}

export interface KpiOptions {
  /** Report date. */
  readonly today: IsoDate;
  readonly filter?: KpiFilter;
}

/**
 * D52: one KPI answer runs several rules over the same rows (summary, subcontractors, progress, per project). The
 * evaluation is remembered per rows array, settings object and report date, and forgotten with the rows (WeakMap): the
 * rows are immutable inputs and nobody mutates the evaluated rows (callers only filter, map and copy them).
 */
const evaluated = new WeakMap<
  readonly SubmittalRowData[],
  WeakMap<ProjectSettings, Map<IsoDate, readonly EvaluatedRow[]>>
>();

function evaluatedRowsOf(project: ProjectRows, today: IsoDate): readonly EvaluatedRow[] {
  let bySettings = evaluated.get(project.rows);
  if (bySettings === undefined) {
    bySettings = new WeakMap();
    evaluated.set(project.rows, bySettings);
  }
  let byDate = bySettings.get(project.settings);
  if (byDate === undefined) {
    byDate = new Map();
    bySettings.set(project.settings, byDate);
  }
  let rows = byDate.get(today);
  if (rows === undefined) {
    rows = evaluateRows(project.rows, project.settings, today);
    byDate.set(today, rows);
  }
  return rows;
}

/**
 * Evaluates each project with its own settings (review days, Lists), then applies the filter. Retired legacy rows are
 * left out. `withDates: false` ignores the date range (monthly progress has its own 12-month window).
 */
export function selectRows(
  projects: readonly ProjectRows[],
  options: KpiOptions,
  withDates = true,
): EvaluatedRow[] {
  const filter = options.filter ?? {};
  return projects.flatMap((p) =>
    evaluatedRowsOf(p, options.today).filter((e) => !e.row.retired && matchesFilter(e, filter, withDates)),
  );
}
