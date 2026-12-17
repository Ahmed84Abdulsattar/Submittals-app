import { REVISION_STATES, STATUSES, type RevisionState, type Status } from '../codes';
import { subcontractorKey } from '../rules/subcontractor-key';
import { ratio } from '../ratio';
import { listKey } from '../rules/classification';
import { emptyTally, overdueAgesOf, rejectionOf, tilesOf, toBar, type Tally } from './tally';
import type {
  BreakdownBar,
  KpiSummary,
  MonthlyProgress,
  StatusTableRow,
  StatusShare,
  SubcontractorKpis,
} from './types';

/**
 * Sums of stored results with rates recomputed from the sums, never averaged (ADR-0010: the portfolio figure of a closed
 * month = the sum of that month's project snapshots). Inputs are results of the same report month.
 */

function summaryTally(k: KpiSummary): Tally {
  const t = emptyTally();
  t.total = k.tiles.total;
  t.categories.APPROVED = k.tiles.approved.count;
  t.categories.UNDER_REVIEW = k.tiles.underReview.count;
  t.categories.REJECTED = k.tiles.reviseOrRejected.count;
  t.categories.NOT_SUBMITTED = k.bases.notSubmitted;
  const known = t.categories.APPROVED + t.categories.UNDER_REVIEW + t.categories.REJECTED;
  t.categories.OTHER = t.total - known - t.categories.NOT_SUBMITTED;
  t.statuses = { ...k.statusCounts };
  t.overdue = k.tiles.overdue.count;
  t.overdueAges = t.overdueAges.map((zero, i) => k.overdueAges?.[i]?.count ?? zero);
  t.withConsultant = k.bases.withConsultant;
  t.lateVsPlan = k.tiles.lateVsPlan.count;
  t.clearCopyReminders = k.clearCopyReminders;
  return t;
}

/** A 100 %-stacked bar of a whole summary (e.g. one log type): the summary's tiles, NS and E/TR in one bar. */
export function summaryBar(key: string, label: string, summary: KpiSummary): BreakdownBar {
  return toBar(key, label, summaryTally(summary));
}

function addTallies(tallies: readonly Tally[]): Tally {
  const sum = emptyTally();
  for (const t of tallies) {
    sum.total += t.total;
    for (const c of Object.keys(sum.categories) as (keyof Tally['categories'])[]) {
      sum.categories[c] += t.categories[c];
    }
    for (const s of STATUSES) sum.statuses[s] = (sum.statuses[s] ?? 0) + (t.statuses[s] ?? 0);
    sum.overdue += t.overdue;
    sum.overdueAges = sum.overdueAges.map((n, i) => n + (t.overdueAges[i] ?? 0));
    sum.withConsultant += t.withConsultant;
    sum.lateVsPlan += t.lateVsPlan;
    sum.clearCopyReminders += t.clearCopyReminders;
  }
  return sum;
}

function barTally(b: BreakdownBar): Tally {
  const t = emptyTally();
  t.total = b.total;
  t.categories.APPROVED = b.approved.count;
  t.categories.UNDER_REVIEW = b.underReview.count;
  t.categories.REJECTED = b.reviseOrRejected.count;
  t.categories.NOT_SUBMITTED = b.notSubmitted.count;
  t.categories.OTHER = b.other.count;
  t.overdue = b.overdue.count;
  t.withConsultant = b.withConsultant;
  return t;
}

/** Merges bars by key (first appearance order; labels of the first occurrence). */
export function mergeBars(lists: readonly (readonly BreakdownBar[])[]): BreakdownBar[] {
  const merged = new Map<string, { label: string; tallies: Tally[] }>();
  for (const bar of lists.flat()) {
    const entry = merged.get(bar.key) ?? { label: bar.label, tallies: [] };
    entry.tallies.push(barTally(bar));
    merged.set(bar.key, entry);
  }
  return [...merged].map(([key, e]) => toBar(key, e.label, addTallies(e.tallies)));
}

function mergeShares(lists: readonly (readonly StatusShare[])[], total: number): StatusShare[] {
  const merged = new Map<Status, StatusShare>();
  for (const s of lists.flat()) {
    const count = (merged.get(s.status)?.count ?? 0) + s.count;
    merged.set(s.status, { ...s, count, rate: null });
  }
  return [...merged.values()].map((s) => ({ ...s, rate: ratio(s.count, total) }));
}

/** Adds the same line of several projects up: counts are summed, rates come from the sums. */
function mergeTables<T extends StatusTableRow>(lists: readonly (readonly T[])[], keyOf: (line: T) => string): T[] {
  const lines = new Map<string, T[]>();
  for (const line of lists.flat()) lines.set(keyOf(line), [...(lines.get(keyOf(line)) ?? []), line]);
  return [...lines.values()].flatMap((same) => {
    const [first] = same;
    if (first === undefined) return [];
    const total = same.reduce((n, l) => n + l.total, 0);
    const approved = same.reduce((n, l) => n + l.statuses.reduce((m, s) => m + (s.status === 'A' || s.status === 'B' ? s.count : 0), 0), 0);
    const overdue = same.some((l) => l.overdue === null) ? null : same.reduce((n, l) => n + (l.overdue ?? 0), 0);
    return [{ ...first, total, statuses: mergeShares(same.map((l) => l.statuses), total), overdue, approvalRate: ratio(approved, total) }];
  });
}

function sumStates(list: readonly KpiSummary[]): Record<RevisionState, number> {
  const states = { L: 0, S: 0, X: 0 };
  for (const k of list) for (const s of REVISION_STATES) states[s] += k.revisionStates[s];
  return states;
}

/** Portfolio summary from per-project summaries; `targets` = the projects' rejection targets in force. */
export function mergeKpiSummaries(
  list: readonly KpiSummary[],
  targets: readonly number[],
): KpiSummary {
  const t = addTallies(list.map(summaryTally));
  const tiles = tilesOf(t);
  const bars = (pick: (k: KpiSummary) => readonly BreakdownBar[]) => mergeBars(list.map(pick));
  return {
    reportDate: list[0]?.reportDate ?? '',
    tiles,
    // A sum over a month that does not have them would be too small.
    ...(list.every((k) => k.overdueAges !== undefined) ? { overdueAges: overdueAgesOf(t) } : {}),
    bases: {
      total: t.total,
      withConsultant: t.withConsultant,
      notSubmitted: t.categories.NOT_SUBMITTED,
    },
    approvalRate: tiles.approved.rate,
    rejection: rejectionOf(t, targets),
    statusDistribution: mergeShares(
      list.map((k) => k.statusDistribution),
      t.total,
    ),
    statusCounts: Object.fromEntries(STATUSES.map((s) => [s, t.statuses[s] ?? 0])) as Record<
      Status,
      number
    >,
    revisionStates: sumStates(list),
    byDiscipline: bars((k) => k.byDiscipline),
    byGroup: bars((k) => k.byGroup),
    byCategory: bars((k) => k.byCategory),
    bySubcontractor: bars((k) => k.bySubcontractor).sort((a, b) => b.total - a.total),
    byLocation2: bars((k) => k.byLocation2),
    statusByGroup: mergeTables(list.map((k) => k.statusByGroup), (l) => listKey(l.group)),
    statusByCategory: mergeTables(list.map((k) => k.statusByCategory), (l) => listKey(l.category)),
    clearCopyReminders: t.clearCopyReminders,
  };
}

/** Sums monthly progress of the same window month by month; cumulative % recomputed. */
export function mergeProgress(list: readonly MonthlyProgress[]): MonthlyProgress {
  const first = list[0];
  let cumulativeSubmitted = 0;
  let cumulativeApproved = 0;
  const months = (first?.months ?? []).map((m) => {
    const same = list.map((p) => p.months.find((x) => x.month === m.month));
    const submitted = same.reduce((n, x) => n + (x?.submitted ?? 0), 0);
    const approved = same.reduce((n, x) => n + (x?.approved ?? 0), 0);
    cumulativeSubmitted += submitted;
    cumulativeApproved += approved;
    const cumulativeApprovalRate = ratio(cumulativeApproved, cumulativeSubmitted);
    return {
      month: m.month,
      submitted,
      approved,
      cumulativeSubmitted,
      cumulativeApproved,
      cumulativeApprovalRate,
    };
  });
  return { reportMonth: first?.reportMonth ?? '', months };
}

/** Sums subcontractor rows by key; approval rate recomputed; largest first. */
export function mergeSubcontractors(
  lists: readonly (readonly SubcontractorKpis[])[],
): SubcontractorKpis[] {
  const merged = new Map<string, SubcontractorKpis>();
  for (const stored of lists.flat()) {
    // Re-keyed from the spelling, so snapshots frozen under an older key rule (ADR-0015, Dec 2026 legal forms) merge with
    // today's keys; the frozen counts themselves never change.
    const s = { ...stored, key: subcontractorKey(stored.name.trim() === '' ? stored.key : stored.name) };
    const prev = merged.get(s.key);
    if (prev === undefined) {
      merged.set(s.key, s);
      continue;
    }
    merged.set(s.key, {
      ...prev,
      total: prev.total + s.total,
      approved: prev.approved + s.approved,
      underReview: prev.underReview + s.underReview,
      reviseOrRejected: prev.reviseOrRejected + s.reviseOrRejected,
      overdue: prev.overdue + s.overdue,
    });
  }
  return [...merged.values()]
    .map((s) => ({ ...s, approvalRate: ratio(s.approved, s.total) }))
    .sort((a, b) => b.total - a.total || a.name.localeCompare(b.name));
}
