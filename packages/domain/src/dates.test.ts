import { describe, expect, it } from 'vitest';
import {
  addDays,
  addMonths,
  daysBetween,
  endOfMonth,
  isIsoDate,
  monthOf,
  monthsEnding,
} from './dates';
import { InvalidDateError } from './errors';

describe('dates', () => {
  it('validates ISO calendar dates', () => {
    expect(isIsoDate('2026-02-28')).toBe(true);
    expect(isIsoDate('2026-02-30')).toBe(false);
    expect(() => monthOf('15/09/2026')).toThrow(InvalidDateError);
  });

  it('counts and adds calendar days', () => {
    expect(daysBetween('2026-09-20', '2026-10-19')).toBe(29);
    expect(addDays('2026-12-25', 14)).toBe('2027-01-08');
  });

  it('works with months', () => {
    expect(addMonths('2026-01', -2)).toBe('2025-11');
    expect(endOfMonth('2028-02')).toBe('2028-02-29');
    expect(monthsEnding('2026-10', 12)).toEqual([
      '2025-11',
      '2025-12',
      '2026-01',
      '2026-02',
      '2026-03',
      '2026-04',
      '2026-05',
      '2026-06',
      '2026-07',
      '2026-08',
      '2026-09',
      '2026-10',
    ]);
  });
});
