import { describe, expect, it } from 'vitest';
import { inPeriod, periodDays } from './export-period';

describe('export period (ADR-0031)', () => {
  it('turns whole months into the first and the last day, and no months into no range', () => {
    expect(periodDays({})).toEqual({});
    expect(periodDays({ fromMonth: '2026-01', toMonth: '2026-03' })).toEqual({ from: '2026-01-01', to: '2026-03-31' });
    expect(periodDays({ fromMonth: '2028-02', toMonth: '2028-02' })).toEqual({ from: '2028-02-01', to: '2028-02-29' });
    expect(periodDays({ fromMonth: '2026-11', toMonth: '2026-12' })).toEqual({ from: '2026-11-01', to: '2026-12-31' });
  });

  it('places a correction by the month it was made in the business time zone', () => {
    const period = { fromMonth: '2026-02', toMonth: '2026-03' };
    expect(inPeriod('2026-02-01T00:00:00.000Z', period, 'UTC')).toBe(true);
    expect(inPeriod('2026-03-31T23:59:59.999Z', period, 'UTC')).toBe(true);
    expect(inPeriod('2026-01-31T23:59:59.999Z', period, 'UTC')).toBe(false);
    expect(inPeriod('2026-04-01T00:00:00.000Z', period, 'UTC')).toBe(false);
    expect(inPeriod('2020-01-01T00:00:00.000Z', {}, 'UTC')).toBe(true);
  });

  it('a correction made after midnight in Dubai belongs to the next month there, not the UTC one', () => {
    // 31 Jan 2026 21:30 UTC is 1 Feb 2026 01:30 in Asia/Dubai (UTC+4); 31 Mar 2026 21:00 UTC is 1 Apr 01:00.
    const february = { fromMonth: '2026-02', toMonth: '2026-02' };
    expect(inPeriod('2026-01-31T21:30:00.000Z', february, 'Asia/Dubai')).toBe(true);
    expect(inPeriod('2026-01-31T21:30:00.000Z', february, 'UTC')).toBe(false);
    expect(inPeriod('2026-03-31T21:00:00.000Z', { fromMonth: '2026-03', toMonth: '2026-03' }, 'Asia/Dubai')).toBe(false);
  });
});
