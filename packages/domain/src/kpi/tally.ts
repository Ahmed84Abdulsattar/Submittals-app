import type { KpiCategory, Status } from '../codes';
import type { EvaluatedRow } from '../evaluate/types';
import { ratio } from '../ratio';
import { OVERDUE_AGES, isOverdueWithin } from '../rules/overdue-age';
import type { BreakdownBar, CountWithRate, KpiTiles, OverdueAgeCount, RejectionVsTarget } from './types';

/** Mutable counter over latest rows; turned into result shapes at the end. */
export interface Tally {
  total: number;
  categories: Record<KpiCategory, number>;
  statuses: Partial<Record<Status, number>>;
  overdue: number;
  /** The overdue rows per `OVERDUE_AGES`, in that order. */
  overdueAges: number[];
  withConsultant: number;
  lateVsPlan: number;
  clearCopyReminders: number;
}

export function emptyTally(): Tally {
  return {
    total: 0,
    categories: { APPROVED: 0, UNDER_REVIEW: 0, REJECTED: 0, NOT_SUBMITTED: 0, OTHER: 0 },
    statuses: {},
    overdue: 0,
    overdueAges: OVERDUE_AGES.map(() => 0),
    withConsultant: 0,
    lateVsPlan: 0,
    clearCopyReminders: 0,
  };
}

/**
 * Counts one row that the KPIs count (callers filter with `isCounted`). A row without a status (no code, no dates) is in
 * the total and in no status, exactly as the Total of the template's Dashboard counts it.
 */
export function addRow(tally: Tally, e: EvaluatedRow): void {
  tally.total += 1;
  tally.categories[e.kpiCategory ?? 'OTHER'] += 1;
  if (e.status !== null) tally.statuses[e.status] = (tally.statuses[e.status] ?? 0) + 1;
  // Overdue is a share of the rows with the consultant: an Overdue Days value left on a returned row never counts.
  if (isOverdueWithin(e)) tally.overdue += 1;
  OVERDUE_AGES.forEach((age, i) => {
    if (isOverdueWithin(e, age)) tally.overdueAges[i] = (tally.overdueAges[i] ?? 0) + 1;
  });
  if (e.withConsultant) tally.withConsultant += 1;
  if (e.lateVsPlan) tally.lateVsPlan += 1;
  if (e.clearCopyReminder) tally.clearCopyReminders += 1;
}

/** KPIs count every latest revision, as the template's `COUNTIFS(state, "L", Ref, "<>")`; retired legacy rows never count (docs/05 §5, ADR-0011). */
export function isCounted(e: EvaluatedRow): boolean {
  return e.revisionState === 'L' && !e.row.retired;
}

export function tallyOf(rows: readonly EvaluatedRow[]): Tally {
  const tally = emptyTally();
  for (const e of rows) addRow(tally, e);
  return tally;
}

export function countWithRate(count: number, base: number): CountWithRate {
  return { count, rate: ratio(count, base) };
}

/** A 100 %-stacked bar; every rate ÷ the bar's total. */
export function toBar(key: string, label: string, t: Tally): BreakdownBar {
  const share = (n: number): CountWithRate => countWithRate(n, t.total);
  return {
    key,
    label,
    total: t.total,
    approved: share(t.categories.APPROVED),
    underReview: share(t.categories.UNDER_REVIEW),
    reviseOrRejected: share(t.categories.REJECTED),
    notSubmitted: share(t.categories.NOT_SUBMITTED),
    other: share(t.categories.OTHER),
    // Same base as the Overdue tile: rows with the consultant (D13).
    overdue: countWithRate(t.overdue, t.withConsultant),
    withConsultant: t.withConsultant,
  };
}

/** The overdue rows by how late they are; the counts add up to the Overdue tile. */
export const overdueAgesOf = (t: Tally): OverdueAgeCount[] => OVERDUE_AGES.map((age, i) => ({ ...age, count: t.overdueAges[i] ?? 0 }));

export function tilesOf(t: Tally): KpiTiles {
  return {
    total: t.total,
    approved: countWithRate(t.categories.APPROVED, t.total),
    underReview: countWithRate(t.categories.UNDER_REVIEW, t.total),
    reviseOrRejected: countWithRate(t.categories.REJECTED, t.total),
    overdue: countWithRate(t.overdue, t.withConsultant),
    lateVsPlan: countWithRate(t.lateVsPlan, t.categories.NOT_SUBMITTED),
  };
}

/** Rejection rate vs target (D3); with several projects the target is shown only when they all share it. */
export function rejectionOf(t: Tally, targets: readonly number[]): RejectionVsTarget {
  const rate = ratio(t.categories.REJECTED, t.total);
  const unique = [...new Set(targets)];
  const target = unique.length === 1 ? (unique[0] ?? null) : null;
  return { rate, target, met: rate === null || target === null ? null : rate < target };
}
