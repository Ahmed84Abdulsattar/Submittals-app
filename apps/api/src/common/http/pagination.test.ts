import { describe, expect, it } from 'vitest';
import { pageWindow, paginate, sortTerms, toPage } from './pagination';

describe('pageWindow', () => {
  it('defaults to page 1 of 50', () => {
    expect(pageWindow()).toEqual({ page: 1, pageSize: 50, skip: 0, take: 50 });
  });

  it('computes skip and caps the page size at 200', () => {
    expect(pageWindow({ page: 3, pageSize: 20 })).toMatchObject({ skip: 40, take: 20 });
    expect(pageWindow({ pageSize: 9999 }).pageSize).toBe(200);
  });
});

describe('toPage / paginate', () => {
  it('builds the envelope', () => {
    expect(toPage(['a'], 101, pageWindow({ pageSize: 50 }))).toEqual({
      items: ['a'],
      page: 1,
      pageSize: 50,
      total: 101,
      totalPages: 3,
    });
  });

  it('pages a loaded list and reports 0 pages when empty', () => {
    const all = Array.from({ length: 5 }, (_, i) => i);
    expect(paginate(all, pageWindow({ page: 2, pageSize: 2 })).items).toEqual([2, 3]);
    expect(paginate([], pageWindow()).totalPages).toBe(0);
  });
});

describe('sortTerms', () => {
  const columns = { submittalRef: 'submittal_ref', dateSubmitted: 'date_submitted' } as const;
  const fallback = { column: 'submittal_ref', direction: 'asc' } as const;

  it('maps the field and adds a tie breaker', () => {
    expect(sortTerms({ field: 'dateSubmitted', direction: 'desc' }, columns, fallback)).toEqual([
      { column: 'date_submitted', direction: 'desc' },
      { column: 'id', direction: 'asc' },
    ]);
  });

  it('uses the fallback without a sort', () => {
    expect(sortTerms(undefined, columns, fallback)).toHaveLength(2);
  });
});
