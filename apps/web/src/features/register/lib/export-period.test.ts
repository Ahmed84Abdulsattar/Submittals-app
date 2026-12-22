import { describe, expect, it } from 'vitest';
import { exportQueryOf } from '../hooks/use-export';
import { project } from '../test/harness';
import { EXPORT_MONTHS_BACK, WHOLE_PROJECT, currentMonth, exportMonths, monthsFromOn, periodParams, thisMonthPeriod, withFrom, withTo } from './export-period';
import { exportFilterTexts, hasDayFilter } from './export-summary';

const now = '2026-12-18';

describe('export period (ADR-0031)', () => {
  it('offers the last 36 months, newest first, ending with the current month of the business day', () => {
    const months = exportMonths(now);
    expect(months).toHaveLength(EXPORT_MONTHS_BACK);
    expect(months[0]).toBe('2026-12');
    expect(months.at(-1)).toBe('2024-01');
    // 1 Jan 2027 at 03:30 in Dubai is still 31 Dec in UTC: the business day decides.
    expect(currentMonth('2027-01-01')).toBe('2027-01');
  });

  it('starts at the project\'s first month when it is known, never after the current month', () => {
    expect(exportMonths(now, '2026-10')).toEqual(['2026-12', '2026-11', '2026-10']);
    expect(exportMonths(now, '2027-02')).toHaveLength(EXPORT_MONTHS_BACK);
  });

  it('starts with the current month in both pickers, and To never goes before From', () => {
    const start = thisMonthPeriod(now);
    expect(start).toEqual({ kind: 'months', from: '2026-12', to: '2026-12' });
    expect(withFrom({ kind: 'months', from: '2026-01', to: '2026-03' }, '2026-05')).toEqual({ kind: 'months', from: '2026-05', to: '2026-05' });
    expect(withFrom({ kind: 'months', from: '2026-01', to: '2026-03' }, '2026-02')).toEqual({ kind: 'months', from: '2026-02', to: '2026-03' });
    expect(withTo({ kind: 'months', from: '2026-05', to: '2026-06' }, '2026-04')).toEqual({ kind: 'months', from: '2026-05', to: '2026-05' });
    expect(monthsFromOn(['2026-12', '2026-11', '2026-10', '2026-09'], '2026-10')).toEqual(['2026-12', '2026-11', '2026-10']);
  });

  it('sends both months or none', () => {
    expect(periodParams(WHOLE_PROJECT)).toEqual({});
    expect(periodParams({ kind: 'months', from: '2026-01', to: '2026-03' })).toEqual({ fromMonth: '2026-01', toMonth: '2026-03' });
  });
});

describe('export query and summary', () => {
  const query = {
    logType: 'SD' as const,
    status: ['B'],
    q: 'ARC',
    discipline: ['ARC'],
    from: '2026-01-01',
    to: '2026-02-28',
    page: 2,
    pageSize: 50,
  };

  it('keeps the filters and sort, drops the paging and the day range, adds the months', () => {
    expect(exportQueryOf(query, { kind: 'months', from: '2026-01', to: '2026-01' })).toEqual({
      logType: 'SD',
      status: ['B'],
      q: 'ARC',
      discipline: ['ARC'],
      fromMonth: '2026-01',
      toMonth: '2026-01',
    });
  });

  it('names the filters that apply, never the day range', () => {
    const texts = exportFilterTexts(query, [project]);
    expect(texts).toContain('Discipline: ARC');
    expect(texts.some((t) => t.startsWith('Status: ') && t.includes('(B)'))).toBe(true);
    expect(texts.some((t) => t.includes('2026-01-01') || t.includes('Submitted'))).toBe(false);
    expect(hasDayFilter(query)).toBe(true);
    expect(exportFilterTexts({ logType: 'SD' }, [project])).toEqual([]);
    expect(hasDayFilter({ logType: 'SD' })).toBe(false);
  });
});
