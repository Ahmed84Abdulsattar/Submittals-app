import { describe, expect, it } from 'vitest';
import { MONTH_NAMES, monthNameOf, shortMonthText } from './month-text';

describe('month text', () => {
  it('names the twelve months, nothing outside them', () => {
    expect(MONTH_NAMES).toHaveLength(12);
    expect([monthNameOf(1), monthNameOf(12), monthNameOf(0), monthNameOf(13)]).toEqual(['January', 'December', '', '']);
  });

  it('writes a month as "Jan 2026"', () => {
    expect(shortMonthText('2026-01')).toBe('Jan 2026');
    expect(shortMonthText('2025-12')).toBe('Dec 2025');
  });
});
