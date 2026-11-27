import { monthOf, monthsEnding, type IsoMonth } from '../dates';
import type { EvaluatedRow } from '../evaluate/types';
import { ratio } from '../ratio';
import { selectRows, type KpiOptions, type ProjectRows } from './compute-kpis';
import type { MonthlyProgress, MonthlyProgressPoint } from './types';

/** Length of the progress window (the template's Dashboard shows 12 months). */
export const PROGRESS_MONTHS = 12;

/**
 * Monthly progress of an evaluated population (docs/05 §5, the one exception to "latest only"): EVERY revision counts.
 * For the 12 months ending in the report month: submitted = rows with Date Submitted in the month; approved = rows in
 * the APPROVED bucket (A, B) with Date Returned in the month; cumulative approval % = running Σ approved ÷ running Σ
 * submitted inside the window (null while nothing was submitted). Rows dated before the window are not counted.
 */
export function summariseProgress(
  population: readonly EvaluatedRow[],
  reportMonth: IsoMonth,
): MonthlyProgress {
  const months = monthsEnding(reportMonth, PROGRESS_MONTHS);
  const submitted = new Map<IsoMonth, number>();
  const approved = new Map<IsoMonth, number>();
  const bump = (map: Map<IsoMonth, number>, month: IsoMonth): void => {
    map.set(month, (map.get(month) ?? 0) + 1);
  };
  for (const e of population) {
    if (e.row.dateSubmitted !== null) bump(submitted, monthOf(e.row.dateSubmitted));
    if (e.kpiCategory === 'APPROVED' && e.row.dateReturned !== null)
      bump(approved, monthOf(e.row.dateReturned));
  }
  let cumulativeSubmitted = 0;
  let cumulativeApproved = 0;
  const points = months.map((month): MonthlyProgressPoint => {
    const point = {
      month,
      submitted: submitted.get(month) ?? 0,
      approved: approved.get(month) ?? 0,
    };
    cumulativeSubmitted += point.submitted;
    cumulativeApproved += point.approved;
    const cumulativeApprovalRate = ratio(cumulativeApproved, cumulativeSubmitted);
    return { ...point, cumulativeSubmitted, cumulativeApproved, cumulativeApprovalRate };
  });
  return { reportMonth, months: points };
}

/**
 * Monthly progress for one or more projects (portfolio = summed counts, rate recomputed). Uses the dashboard filters
 * except the date range (the 12-month window ending in the report date's month replaces it).
 */
export function computeMonthlyProgress(
  projects: readonly ProjectRows[],
  options: KpiOptions,
): MonthlyProgress {
  return summariseProgress(selectRows(projects, options, false), monthOf(options.today));
}
