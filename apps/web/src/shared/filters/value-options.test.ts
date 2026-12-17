import { describe, expect, it } from 'vitest';
import { filterChips } from './filter-chips';
import { valueOptions } from './report-filter-bar';

describe('rows without a known discipline, group or category', () => {
  it('are "Unassigned" in the list, after every other value', () => {
    expect(valueOptions(['?', '1.04 Concrete Works', 'ARC'])).toEqual([
      { value: '1.04 Concrete Works', label: '1.04 Concrete Works' },
      { value: 'ARC', label: 'ARC' },
      { value: '?', label: 'Unassigned' },
    ]);
  });

  it('are "Unassigned" in the chip too', () => {
    expect(filterChips({ logType: 'SD', category: ['?'] }, ['category'])[0]?.value).toBe('Unassigned');
  });
});
