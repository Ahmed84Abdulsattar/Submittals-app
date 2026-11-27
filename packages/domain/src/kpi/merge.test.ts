import { describe, expect, it } from 'vitest';
import { msSampleRows, unifiedSettings } from '../__tests__/builders';
import { sdSyntheticRows } from '../__tests__/sd-synthetic.fixture';
import { computeKpis, computePortfolioKpis } from './compute-kpis';
import { mergeKpiSummaries, mergeProgress, mergeSubcontractors } from './merge';
import { computeMonthlyProgress } from './progress';
import { computeSubcontractorKpis } from './subcontractors';
import type { BreakdownBar } from './types';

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
