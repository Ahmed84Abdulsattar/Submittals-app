import type { ProjectSettings } from './project';
import type { SubmittalRowData } from './submittal';
import { computeKpis } from './kpi/compute-kpis';

/**
 * "Agrees with the Excel Dashboard" (ADR-0027): the figures Excel saved on the Dashboard sheet of a log beside the app's own
 * figures for the same file, before corrections. It only reports: the app never changes a figure to match.
 * Late vs plan is left out, because it changes with the day.
 */
export const DASHBOARD_FIGURES = ['total', 'approved', 'underReview', 'reviseOrRejected', 'overdue', 'approvalRate'] as const;
export type DashboardFigure = (typeof DASHBOARD_FIGURES)[number];

/** Counts, and the approval rate as a fraction of 1. Null: Excel saved no value, or a rate without submittals. */
export type DashboardValues = Readonly<Record<DashboardFigure, number | null>>;

export const NO_DASHBOARD_VALUES: DashboardValues = {
  total: null, approved: null, underReview: null, reviseOrRejected: null, overdue: null, approvalRate: null,
};

/** What an import keeps with the file. */
export interface DashboardFigures {
  readonly excel: DashboardValues;
  readonly app: DashboardValues;
}

export interface DashboardComparison {
  readonly figure: DashboardFigure;
  readonly excel: number | null;
  readonly app: number | null;
  /** Null: Excel saved no value, so nothing can be said. */
  readonly agrees: boolean | null;
}

/** DIFFERS: at least one figure differs. NOT_SAVED: none differs, but Excel did not save every one of them. */
export type DashboardResult = 'AGREES' | 'DIFFERS' | 'NOT_SAVED';

export interface DashboardCheck {
  readonly result: DashboardResult;
  readonly figures: readonly DashboardComparison[];
}

/** Rates are shown to one decimal of a percent: a smaller difference is rounding, not another figure. */
const RATE_TOLERANCE = 0.0005;

/** The app's figures of the rows of one file. None of them depends on `today` (Overdue Days is read as it was saved). */
export function dashboardValuesOf(rows: readonly SubmittalRowData[], settings: ProjectSettings, today: string): DashboardValues {
  const { tiles } = computeKpis(rows, settings, { today });
  return {
    total: tiles.total,
    approved: tiles.approved.count,
    underReview: tiles.underReview.count,
    reviseOrRejected: tiles.reviseOrRejected.count,
    overdue: tiles.overdue.count,
    approvalRate: tiles.approved.rate,
  };
}

function rateAgrees(excel: number | null, app: number | null): boolean | null {
  // No submittals: the app has no rate, Excel leaves the cell blank or shows 0 %.
  if (app === null) return excel === null || excel === 0;
  return excel === null ? null : Math.abs(excel - app) <= RATE_TOLERANCE;
}

const countAgrees = (excel: number | null, app: number | null): boolean | null => (excel === null ? null : excel === app);

export function compareWithDashboard({ excel, app }: DashboardFigures): DashboardCheck {
  const figures = DASHBOARD_FIGURES.map((figure): DashboardComparison => {
    const agrees = figure === 'approvalRate' ? rateAgrees : countAgrees;
    return { figure, excel: excel[figure], app: app[figure], agrees: agrees(excel[figure], app[figure]) };
  });
  if (figures.some((f) => f.agrees === false)) return { result: 'DIFFERS', figures };
  return { result: figures.some((f) => f.agrees === null) ? 'NOT_SAVED' : 'AGREES', figures };
}
