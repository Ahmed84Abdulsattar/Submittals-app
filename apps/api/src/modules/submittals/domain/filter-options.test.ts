import { describe, expect, it } from 'vitest';
import { filterOptionsOf, mergeOptionValues, optionValuesOf } from './filter-options';
import { caseViews } from './register-cases.fixture';
import { viewRows } from './row-views';
import { storedRow, testSettings, TODAY } from './rows.fixture';

describe('filter options of merged subcontractor names (ADR-0015 A2)', () => {
  const rows = ['Gulf Stl', 'GULF STEEL', 'Beta'].map((subcontractor, i) => storedRow({ submittalRef: `R-${i}`, subcontractor }));
  const optionsWith = (settings: ReturnType<typeof testSettings>) => filterOptionsOf(viewRows(rows, [], settings, TODAY)).subcontractors;

  it('offers one value under the chosen name, and both names again without the merge', () => {
    const subcontractorAliases = [{ fromKey: 'gulfstl', toKey: 'gulfsteel', toName: 'Gulf Steel LLC' }];
    expect(optionsWith({ ...testSettings(), subcontractorAliases })).toEqual(['Beta', 'Gulf Steel LLC']);
    expect(optionsWith(testSettings())).toEqual(['Beta', 'GULF STEEL', 'Gulf Stl']);
  });
});

describe('option values kept per log and merged (ADR-0029 section 5)', () => {
  it('merges the values of logs to what the rows of all of them give', () => {
    const views = caseViews();
    const parts = [views.slice(0, 7), views.slice(7, 15), views.slice(15)];
    expect(mergeOptionValues(parts.map(optionValuesOf))).toEqual(filterOptionsOf(views));
    expect(mergeOptionValues([])).toEqual(filterOptionsOf([]));
  });

  it('keeps the first spelling per value in row order, unsorted, live rows only', () => {
    const rows = [
      storedRow({ submittalRef: 'R-1', subcontractor: ' beta ' }),
      storedRow({ submittalRef: 'R-2', subcontractor: 'Alpha' }),
      storedRow({ submittalRef: 'R-3', subcontractor: 'BETA' }),
      storedRow({ submittalRef: 'R-4', subcontractor: 'Gone' }, { removedAt: '2026-10-02T00:00:00Z' }),
    ];
    expect(optionValuesOf(viewRows(rows, [], testSettings(), TODAY)).subcontractors).toEqual(['beta', 'Alpha']);
  });
});
