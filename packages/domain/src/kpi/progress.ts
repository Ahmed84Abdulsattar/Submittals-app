import { monthOf, monthsEnding, type IsoMonth } from '../dates';
import type { EvaluatedRow } from '../evaluate/types';
import { ratio } from '../ratio';
import { addMonthCounts, type MonthCounts } from './digest';
import { selectRows, type KpiOptions, type ProjectRows } from './select';
import type { MonthlyProgress, MonthlyProgressPoint } from './types';

/** Length of the progress window (the template's Dashboard shows 12 months). */
export const PROGRESS_MONTHS = 12;

/** Rows per calendar month, `[submitted, approved]`, while they are being counted. */
export type MonthTally = Record<IsoMonth, [number, number]>;

/**
 * Counts one row in the month counts (docs/05 section 5, the one exception to "latest only": EVERY revision counts):
 * submitted by its Date Submitted; approved (the APPROVED bucket, A and B) by its Date Returned.
 */
export function addToMonths(months: MonthTally, e: EvaluatedRow): void {
  const bump = (month: IsoMonth, index: 0 | 1): void => {
    const at = months[month] ?? [0, 0];
    at[index] += 1;
    months[month] = at;
  };
  if (e.row.dateSubmitted !== null) bump(monthOf(e.row.dateSubmitted), 0);
  if (e.kpiCategory === 'APPROVED' && e.row.dateReturned !== null) bump(monthOf(e.row.dateReturned), 1);
}

/** The month counts of an evaluated population, every month (the 12-month window is cut when read). */
export function monthCountsOf(rows: readonly EvaluatedRow[]): MonthTally {
  const months: MonthTally = {};
  for (const e of rows) addToMonths(months, e);
  return months;
}

/**
 * The 12 months ending in the report month from month counts: cumulative approval % = running Σ approved ÷ running Σ
 * submitted inside the window (null while nothing was submitted). Months before the window are not counted.
 */
export function progressOfMonths(lists: readonly MonthCounts[], reportMonth: IsoMonth): MonthlyProgress {
  const sum: MonthTally = {};
  for (const months of lists) addMonthCounts(sum, months);
  let cumulativeSubmitted = 0;
  let cumulativeApproved = 0;
  const points = monthsEnding(reportMonth, PROGRESS_MONTHS).map((month): MonthlyProgressPoint => {
    const [submitted, approved] = sum[month] ?? [0, 0];
    cumulativeSubmitted += submitted;
    cumulativeApproved += approved;
    const cumulativeApprovalRate = ratio(cumulativeApproved, cumulativeSubmitted);
    return { month, submitted, approved, cumulativeSubmitted, cumulativeApproved, cumulativeApprovalRate };
  });
  return { reportMonth, months: points };
}

/** Monthly progress of an evaluated population (every revision counts). */
export function summariseProgress(population: readonly EvaluatedRow[], reportMonth: IsoMonth): MonthlyProgress {
  return progressOfMonths([monthCountsOf(population)], reportMonth);
}

/**
 * Monthly progress for one or more projects (portfolio = summed counts, rate recomputed). Uses the dashboard filters
 * except the date range (the 12-month window ending in the report date's month replaces it).
 */
export function computeMonthlyProgress(projects: readonly ProjectRows[], options: KpiOptions): MonthlyProgress {
  return summariseProgress(selectRows(projects, options, false), monthOf(options.today));
}
