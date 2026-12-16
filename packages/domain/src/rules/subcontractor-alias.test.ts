import { describe, expect, it } from 'vitest';
import { row, unifiedSettings } from '../__tests__/builders';
import { evaluateRows } from '../evaluate/evaluate-rows';
import { matchesFilter } from '../evaluate/filter';
import { computeKpis } from '../kpi/compute-kpis';
import { combineSubcontractorLogs, subcontractorLogPart } from '../kpi/subcontractor-logs';
import { computeSubcontractorProfile, subcontractorDirectory } from '../kpi/subcontractors';
import type { SubcontractorAlias } from '../project';
import { buildMonthEndSnapshot } from '../snapshot/build-snapshot';
import { planSubcontractorMerge, resolveSubcontractorKey, subcontractorIdentities } from './subcontractor-alias';

const GULF: SubcontractorAlias = { fromKey: 'gulfstl', toKey: 'gulfsteel', toName: 'Gulf Steel LLC' };
const today = '2026-12-15';
const sdOnly = { today, filter: { logTypes: ['SD' as const] } };
const sub = (submittalRef: string, subcontractor: string | null, code: 'A' | 'C') =>
  row({ submittalRef, subcontractor, consultantCode: code, dateSubmitted: '2026-10-05', dateReturned: '2026-10-20' });
const rows = [sub('R-1', 'Gulf Stl', 'A'), sub('R-2', 'GULF STL', 'C'), sub('R-3', 'Gulf Steel', 'A'), sub('R-4', 'Beta', 'A')];
const before = { projectId: 'p1', rows, settings: unifiedSettings() };
const after = { ...before, settings: { ...unifiedSettings(), subcontractorAliases: [GULF] } };

describe('planSubcontractorMerge (ADR-0015 A2)', () => {
  it('names the two keys and keeps the chosen name', () => {
    expect(planSubcontractorMerge([], 'Gulf Stl', 'Gulf Steel LLC')).toEqual(GULF);
  });

  it('refuses a missing name and two spellings that are already one subcontractor', () => {
    for (const [from, to] of [['Gulf Steel', 'GULF STEEL L.L.C.'], ['(none)', 'Beta'], ['Beta', ' - ']] as const)
      expect(() => planSubcontractorMerge([], from, to)).toThrow(expect.objectContaining({ code: 'SUBCONTRACTOR_MERGE_INVALID' }) as Error);
  });

  it('refuses every step that would make a chain, a cycle or a second target', () => {
    const steps = [['Gulf Steel', 'Gulf Stl'], ['Gulf Steel', 'Beta'], ['Beta', 'Gulf Stl'], ['Gulf Stl', 'Beta']] as const;
    for (const [from, to] of steps)
      expect(() => planSubcontractorMerge([GULF], from, to)).toThrow(expect.objectContaining({ code: 'SUBCONTRACTOR_MERGE_CONFLICT' }) as Error);
    // A second name into the same subcontractor is fine.
    expect(planSubcontractorMerge([GULF], 'G Steel', 'Gulf Steel').toKey).toBe('gulfsteel');
  });
});

describe('merged names in every figure', () => {
  it('gives the merged name and the target one identity; other names keep their own', () => {
    const identify = subcontractorIdentities([GULF]);
    expect(identify('gulf stl')).toEqual({ key: 'gulfsteel', mergedName: 'Gulf Steel LLC', keys: ['gulfsteel', 'gulfstl'] });
    expect(identify('Gulf Steel')).toBe(identify('Gulf Stl'));
    expect(identify(null)).toEqual({ key: '(none)', mergedName: null, keys: ['(none)'] });
    expect(resolveSubcontractorKey('Gulf Stl', [GULF])).toBe('gulfsteel');
    expect(resolveSubcontractorKey('Gulf Stl')).toBe('gulfstl');
  });

  it('keeps the Excel value of the row', () => {
    expect(evaluateRows(rows, after.settings, today)[0]?.row.subcontractor).toBe('Gulf Stl');
  });

  it('filters by the merged name, the target or any spelling', () => {
    const evaluated = evaluateRows(rows, after.settings, today);
    for (const name of ['Gulf Stl', 'gulfsteel', 'GULF STEEL LLC'])
      expect(evaluated.filter((e) => matchesFilter(e, { subcontractors: [name] })), name).toHaveLength(3);
    expect(evaluated.filter((e) => matchesFilter(e, { subcontractors: ['Beta'] }))).toHaveLength(1);
  });

  it('counts them once in the directory and the dashboard bars, under the chosen name', () => {
    expect(subcontractorDirectory([before], sdOnly).map((s) => [s.name, s.total])).toEqual([['Gulf Stl', 2], ['Beta', 1], ['Gulf Steel', 1]]);
    const [first, ...others] = subcontractorDirectory([after], sdOnly);
    expect(first).toMatchObject({ key: 'gulfsteel', name: 'Gulf Steel LLC', total: 3, approved: 2 });
    expect(first?.aliases).toEqual(['Gulf Stl', 'GULF STL', 'Gulf Steel']);
    expect(others.map((s) => s.name)).toEqual(['Beta']);
    expect(computeKpis(after.rows, after.settings, sdOnly).bySubcontractor.map((b) => [b.label, b.total])).toEqual([['Gulf Steel LLC', 3], ['Beta', 1]]);
  });

  it('opens the same page from the old key, and undoing gives the old figures back', () => {
    for (const key of ['gulfstl', 'gulfsteel']) {
      expect(computeSubcontractorProfile([after], key, sdOnly)).toMatchObject({ key: 'gulfsteel', name: 'Gulf Steel LLC', totals: { total: 3 } });
      const logs = combineSubcontractorLogs(key, [subcontractorLogPart([after], key, 'SD', { today })]);
      expect(logs).toMatchObject({ key: 'gulfsteel', name: 'Gulf Steel LLC' });
      expect(logs?.logs[0]).toMatchObject({ tiles: { total: 3 }, performance: { ranking: { sample: 3 } } });
    }
    expect(computeSubcontractorProfile([before], 'gulfstl', sdOnly)).toMatchObject({ key: 'gulfstl', totals: { total: 2 } });
  });

  it('a month frozen before a merge keeps both names; one frozen after it has one', () => {
    const close = (settings: typeof before.settings) =>
      buildMonthEndSnapshot({
        rows: rows.map((r, i) => ({ ...r, rowKey: `k${String(i)}` })),
        corrections: [],
        settings,
        logType: 'SD',
        month: '2026-10',
        today,
      }).subcontractors.map((s) => s.name);
    expect(close(before.settings)).toEqual(['Gulf Stl', 'Beta', 'Gulf Steel']);
    expect(close(after.settings)).toEqual(['Gulf Steel LLC', 'Beta']);
  });
});
