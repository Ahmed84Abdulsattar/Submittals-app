import { describe, expect, it } from 'vitest';
import { instantsOfDays, startOfDayIn } from './business-days';

describe('business days as instants', () => {
  it('a business day starts at midnight in the business time zone', () => {
    expect(startOfDayIn('2026-10-20', 'Asia/Dubai')).toEqual(new Date('2026-10-19T20:00:00.000Z'));
    expect(startOfDayIn('2026-10-20', 'UTC')).toEqual(new Date('2026-10-20T00:00:00.000Z'));
    // Daylight saving: London is UTC+1 in summer and UTC+0 in winter.
    expect(startOfDayIn('2026-07-01', 'Europe/London')).toEqual(new Date('2026-06-30T23:00:00.000Z'));
    expect(startOfDayIn('2026-12-01', 'Europe/London')).toEqual(new Date('2026-12-01T00:00:00.000Z'));
  });

  it('a from-to filter covers both days whole, in the business time zone', () => {
    expect(instantsOfDays('2026-10-01', '2026-10-31', 'Asia/Dubai')).toEqual({
      from: new Date('2026-09-30T20:00:00.000Z'),
      to: new Date('2026-10-31T19:59:59.999Z'),
    });
    expect(instantsOfDays(undefined, '2026-12-31', 'UTC')).toEqual({ to: new Date('2026-12-31T23:59:59.999Z') });
    expect(instantsOfDays(undefined, undefined, 'UTC')).toEqual({});
  });
});
