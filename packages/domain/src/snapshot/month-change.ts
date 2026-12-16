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

/** The newest closed month before `month` (a month that was never closed is skipped), or null. */
export function previousClosedMonth(closed: readonly IsoMonth[], month: IsoMonth): IsoMonth | null {
  return closed.reduce<IsoMonth | null>((best, m) => (m < month && (best === null || m > best) ? m : best), null);
}
