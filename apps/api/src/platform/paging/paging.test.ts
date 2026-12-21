import { describe, expect, it } from 'vitest';
import { pageOf, pageWindow, slicePage } from './paging';

describe('pageWindow', () => {
  it('defaults to page 1 of 50', () => {
    expect(pageWindow()).toEqual({ page: 1, pageSize: 50, skip: 0, take: 50 });
  });

  it('computes skip and caps the page size at 200', () => {
    expect(pageWindow({ page: 3, pageSize: 20 })).toMatchObject({ skip: 40, take: 20 });
    expect(pageWindow({ pageSize: 9999 }).pageSize).toBe(200);
  });
});

describe('pageOf / slicePage', () => {
  it('builds the envelope', () => {
    expect(pageOf(['a'], 101, pageWindow({ pageSize: 50 }))).toEqual({
      items: ['a'],
      page: 1,
      pageSize: 50,
      total: 101,
      totalPages: 3,
    });
  });

  it('pages a loaded list and reports 0 pages when empty', () => {
    const all = Array.from({ length: 5 }, (_, i) => i);
    expect(slicePage(all, pageWindow({ page: 2, pageSize: 2 })).items).toEqual([2, 3]);
    expect(slicePage([], pageWindow()).totalPages).toBe(0);
    expect(slicePage(all, pageWindow({ page: 9, pageSize: 2 })).items).toEqual([]);
  });
});
