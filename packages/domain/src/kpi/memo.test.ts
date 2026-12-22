import { describe, expect, it } from 'vitest';
import { msSampleRows, row, unifiedSettings } from '../__tests__/builders';
import { sdSyntheticRows } from '../__tests__/sd-synthetic.fixture';
import { evaluateRows } from '../evaluate/evaluate-rows';
import type { KpiFilter } from '../evaluate/types';
import type { ProjectSettings } from '../project';
import { classificationOf, listKey } from '../rules/classification';
import type { SubmittalRowData } from '../submittal';
import { computeKpis, computePortfolioKpis } from './compute-kpis';
import { computeMonthlyProgress } from './progress';
import type { KpiOptions } from './select';
import { computeSubcontractorKpis, computeSubcontractorProfile, subcontractorDirectory } from './subcontractors';

/**
 * D52: the evaluation memo (per rows array + settings + report date) and the Lists lookup Maps must not change a single
 * figure. Every KPI function is run on fresh copies (nothing to remember: the memo never hits) and on the same frozen
 * inputs twice (the memo hits); the answers must serialise byte for byte the same.
 */

function deepFreeze<T>(value: T): T {
  if (typeof value === 'object' && value !== null && !Object.isFrozen(value)) {
    Object.freeze(value);
    for (const inner of Object.values(value)) deepFreeze(inner);
  }
  return value;
}

const settingsA = unifiedSettings(14, 7);
const settingsB = unifiedSettings(10, 10);
const filters: readonly KpiFilter[] = [{}, { logTypes: ['SD'] }, { logTypes: ['MS'], dateRange: { from: '2026-01-01', to: null } }];
const dates = ['2026-10-19', '2026-11-23'];

function projects(): { projectId: string; rows: SubmittalRowData[]; settings: ProjectSettings }[] {
  return [
    { projectId: 'p1', rows: [...sdSyntheticRows(), ...msSampleRows()], settings: settingsA },
    { projectId: 'p2', rows: msSampleRows(), settings: settingsB },
  ];
}

type Input = ReturnType<typeof projects>;

/** Every KPI answer of the domain, each computed on `input()` (fresh copies: nothing can be remembered). */
function everyAnswer(input: () => Input, options: KpiOptions): string {
  const first = (i: Input) => i[0] ?? { rows: [], settings: settingsA };
  const subcontractor = computeSubcontractorKpis(input(), options)[0]?.key ?? 'none';
  return JSON.stringify([
    computePortfolioKpis(input(), options),
    computeKpis(first(input()).rows, first(input()).settings, options),
    computeSubcontractorKpis(input(), options),
    computeMonthlyProgress(input(), options),
    subcontractorDirectory(input(), options),
    computeSubcontractorProfile(input(), subcontractor, options),
  ]);
}

describe('evaluation memo (D52)', () => {
  it('gives byte-identical answers with and without remembered evaluations', () => {
    const frozen = deepFreeze(projects());
    for (const today of dates)
      for (const filter of filters) {
        const options = { today, filter };
        const withoutMemo = everyAnswer(() => structuredClone(projects()), options);
        expect(everyAnswer(() => frozen, options)).toBe(withoutMemo);
        expect(everyAnswer(() => frozen, options)).toBe(withoutMemo);
      }
  });

  it('keeps the report date and the settings apart (same rows, other date or settings: other figures)', () => {
    const rows = deepFreeze(msSampleRows());
    const at = (today: string, settings: ProjectSettings) =>
      JSON.stringify(computeKpis(rows, settings, { today }));
    expect(at('2026-10-19', settingsA)).toBe(JSON.stringify(computeKpis(msSampleRows(), settingsA, { today: '2026-10-19' })));
    expect(at('2026-12-31', settingsA)).toBe(JSON.stringify(computeKpis(msSampleRows(), settingsA, { today: '2026-12-31' })));
    expect(at('2026-10-19', settingsB)).toBe(JSON.stringify(computeKpis(msSampleRows(), settingsB, { today: '2026-10-19' })));
  });

  it('never mutates the rows nor the remembered evaluation', () => {
    const input = deepFreeze(projects());
    const before = JSON.stringify(input.map((p) => evaluateRows(p.rows, p.settings, '2026-10-19')));
    everyAnswer(() => input, { today: '2026-10-19' });
    everyAnswer(() => input, { today: '2026-10-19', filter: { logTypes: ['MS'] } });
    expect(JSON.stringify(input.map((p) => evaluateRows(p.rows, p.settings, '2026-10-19')))).toBe(before);
  });
});

describe('Lists lookup Maps (D52)', () => {
  /** The previous implementation: a linear find, first match wins. */
  function reference(r: SubmittalRowData, lists: ProjectSettings) {
    const named = (list: readonly { name: string }[], name: string | null) =>
      name === null || name.trim() === '' ? undefined : list.find((e) => listKey(e.name) === listKey(name));
    const item = named(lists.materialItems, r.materialItem) as { category: string } | undefined;
    const name = r.logType === 'MS' ? (item?.category ?? null) : r.category;
    return named(lists.categories, name);
  }

  it('finds the same category as a linear search for every fixture row', () => {
    for (const r of [...sdSyntheticRows(), ...msSampleRows()]) {
      const found = reference(r, settingsA);
      expect(classificationOf(r, settingsA).classification.category).toBe(found?.name ?? '?');
    }
  });

  it('keeps the first entry of duplicated keys, like Array.find', () => {
    const base = unifiedSettings();
    const first = base.categories[0];
    if (first === undefined) throw new TypeError('fixture has categories');
    const lists = {
      ...base,
      categories: [{ ...first, name: ` ${first.name.toUpperCase()} `, group: 'First group' }, ...base.categories],
    };
    const result = classificationOf(row({ category: first.name }), lists);
    expect(result.classification.group).toBe('First group');
    expect(classificationOf(row({ category: first.name }), base).classification.group).toBe(first.group);
  });
});
