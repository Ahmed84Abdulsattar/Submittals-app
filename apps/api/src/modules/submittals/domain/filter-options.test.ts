import { describe, expect, it } from 'vitest';
import { filterOptionsOf } from './filter-options';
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
