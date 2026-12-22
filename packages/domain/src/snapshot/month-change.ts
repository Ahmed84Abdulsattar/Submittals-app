import type { IsoMonth } from '../dates';
import type { KpiTiles, Rate } from '../kpi/types';

/** A month against the closed month before it (docs/05 section 17). */
export type MonthFigureId =
  | 'TOTAL'
  | 'APPROVED'
  | 'UNDER_REVIEW'
  | 'REVISE_OR_REJECTED'
  | 'OVERDUE'
  | 'LATE_VS_PLAN'
  | 'APPROVAL_RATE';

export interface MonthFigure {
  readonly id: MonthFigureId;
  /** Counts, except APPROVAL_RATE: a fraction 0..1, null when there is nothing to rate. */
  readonly before: Rate;
  readonly now: Rate;
  /** now - before; for the approval rate in points of the fraction. Null when either side is unknown. */
  readonly change: Rate;
}

const READERS: readonly (readonly [MonthFigureId, (tiles: KpiTiles) => Rate])[] = [
  ['TOTAL', (t) => t.total],
  ['APPROVED', (t) => t.approved.count],
  ['UNDER_REVIEW', (t) => t.underReview.count],
  ['REVISE_OR_REJECTED', (t) => t.reviseOrRejected.count],
  ['OVERDUE', (t) => t.overdue.count],
  ['LATE_VS_PLAN', (t) => t.lateVsPlan.count],
  ['APPROVAL_RATE', (t) => t.approved.rate],
];

export function monthChange(before: KpiTiles, now: KpiTiles): MonthFigure[] {
  return READERS.map(([id, read]) => {
    const [was, is] = [read(before), read(now)];
    return { id, before: was, now: is, change: was === null || is === null ? null : is - was };
  });
}

/** True for the figure that is a rate (a fraction 0..1), not a count. */
export const isRateFigure = (figure: Pick<MonthFigure, 'id'>): boolean => figure.id === 'APPROVAL_RATE';

/** A change as it is shown: a count, or the approval rate in percentage points. */
export interface MonthFigureChange {
  readonly value: number;
  readonly unit: 'count' | 'pts';
}

/**
 * The change of a figure as every screen and export shows it: counts as they are; the approval rate in percentage
 * points rounded to one decimal (0.0153 -> 1.5 pts), so a change too small to show reads as no change. Null when either
 * side is unknown.
 */
export function monthFigureChangeOf(figure: MonthFigure): MonthFigureChange | null {
  if (figure.change === null) return null;
  if (isRateFigure(figure)) return { value: Math.round(figure.change * 1000) / 10, unit: 'pts' };
  return { value: figure.change, unit: 'count' };
}

/** The newest closed month before `month` (a month that was never closed is skipped), or null. */
export function previousClosedMonth(closed: readonly IsoMonth[], month: IsoMonth): IsoMonth | null {
  return closed.reduce<IsoMonth | null>((best, m) => (m < month && (best === null || m > best) ? m : best), null);
}
