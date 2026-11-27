import { describe, expect, it } from 'vitest';
import { FixedClock, PinnedDayClock, isoDateIn } from './clock';

describe('business dates', () => {
  it('uses the business time zone, not UTC, for "today"', () => {
    // 21:30 UTC on 31 Oct is already 1 Nov in Dubai (UTC+4): the report date and the open month change.
    const instant = new Date('2026-10-31T21:30:00Z');
    expect(isoDateIn(instant, 'UTC')).toBe('2026-10-31');
    expect(isoDateIn(instant, 'Asia/Dubai')).toBe('2026-11-01');
    expect(new FixedClock(instant, 'Asia/Dubai').today()).toBe('2026-11-01');
  });

  it('PinnedDayClock pins the business day but keeps now() real (session expiry is checked against real time)', () => {
    let real = Date.parse('2026-11-18T06:00:00Z');
    const clock = new PinnedDayClock('2026-10-19', () => real);
    expect(clock.today()).toBe('2026-10-19');
    expect(clock.now().toISOString()).toBe('2026-11-18T06:00:00.000Z');
    real += 24 * 3_600_000;
    expect(clock.now().toISOString()).toBe('2026-11-19T06:00:00.000Z');
    expect(clock.today()).toBe('2026-10-19');
  });

  it('pins now() for tests', () => {
    const clock = new FixedClock(new Date('2026-10-19T08:00:00Z'));
    expect(clock.now().toISOString()).toBe('2026-10-19T08:00:00.000Z');
    expect(clock.today()).toBe('2026-10-19');
  });
});
