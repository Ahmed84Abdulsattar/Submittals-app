import { describe, expect, it } from 'vitest';
import { msSampleRows, unifiedSettings } from '../__tests__/builders';
import { sdSyntheticRows } from '../__tests__/sd-synthetic.fixture';
import { computeKpis, computePortfolioKpis } from './compute-kpis';
import { mergeKpiSummaries, mergeProgress, mergeSubcontractors } from './merge';
import { computeMonthlyProgress } from './progress';
import { computeSubcontractorKpis } from './subcontractors';
import type { BreakdownBar, KpiSummary, StatusByGroupRow } from './types';

const today = '2026-10-19';
const ms = { rows: msSampleRows(), settings: unifiedSettings(14, 14) };
const sd = { rows: sdSyntheticRows(), settings: unifiedSettings(14, 7) };
const byKey = (bars: readonly BreakdownBar[]) =>
  Object.fromEntries(bars.filter((b) => b.total > 0).map((b) => [b.key, b]));

describe('merging per-project results (closed-month portfolio)', () => {
  const parts = [ms, sd].map((p) => computeKpis(p.rows, p.settings, { today }));
  const merged = mergeKpiSummaries(parts, [0.1, 0.1]);
  const direct = computePortfolioKpis([ms, sd], { today });

  it('gives the same tiles, bases and counts as computing over all rows', () => {
    expect(merged.tiles).toEqual(direct.tiles);
    expect(merged.bases).toEqual(direct.bases);
    expect(merged.statusCounts).toEqual(direct.statusCounts);
    expect(merged.revisionStates).toEqual(direct.revisionStates);
    expect(merged.rejection).toEqual(direct.rejection);
    expect(merged.clearCopyReminders).toBe(direct.clearCopyReminders);
  });

  it('merges breakdown bars and status shares with recomputed rates', () => {
    expect(byKey(merged.byDiscipline)).toEqual(byKey(direct.byDiscipline));
    expect(byKey(merged.byGroup)).toEqual(byKey(direct.byGroup));
    expect(byKey(merged.bySubcontractor)).toEqual(byKey(direct.bySubcontractor));
    expect(merged.statusDistribution).toEqual(direct.statusDistribution);
  });

  it('merges monthly progress and subcontractor tables', () => {
    const progress = [ms, sd].map((p) => computeMonthlyProgress([p], { today }));
    expect(mergeProgress(progress)).toEqual(computeMonthlyProgress([ms, sd], { today }));
    const subs = [ms, sd].map((p) => computeSubcontractorKpis([p], { today }));
    const all = computeSubcontractorKpis([ms, sd], { today });
    expect(new Set(mergeSubcontractors(subs))).toEqual(new Set(all));
  });
});

describe('merging the status tables of closed months', () => {
  const base = computeKpis(msSampleRows(), unifiedSettings(14, 14), { today });
  const share = (status: 'A' | 'B' | 'C', count: number) => ({ status, description: status, count, rate: null });
  const line = (statuses: ReturnType<typeof share>[], approvalRate: number | null): StatusByGroupRow => ({
    group: 'Structure',
    groupCode: '1',
    total: 4,
    statuses,
    overdue: 0,
    approvalRate,
  });
  const summaryWith = (row: StatusByGroupRow): KpiSummary => ({ ...base, statusByGroup: [row] });

  it("takes each line's approved rows from its own rate: which codes are approved is each project's data", () => {
    // The first project does not count B as approved (1 of 4); the second approves 2 of 4 with A only.
    const first = line([share('A', 1), share('B', 1), share('C', 2)], 0.25);
    const second = line([share('A', 2), share('B', 0), share('C', 2)], 0.5);
    const [merged] = mergeKpiSummaries([summaryWith(first), summaryWith(second)], [0.1, 0.1]).statusByGroup;
    expect(merged?.total).toBe(8);
    expect(merged?.approvalRate).toBe(3 / 8);
  });

  it('has no rate when a line with rows was frozen without one', () => {
    const frozen = line([share('A', 1), share('B', 1), share('C', 2)], null);
    const known = line([share('A', 2), share('B', 0), share('C', 2)], 0.5);
    const [merged] = mergeKpiSummaries([summaryWith(frozen), summaryWith(known)], [0.1, 0.1]).statusByGroup;
    expect(merged?.approvalRate).toBeNull();
  });
});
