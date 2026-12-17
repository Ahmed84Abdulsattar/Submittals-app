import { describe, expect, it } from 'vitest';
import { excelAgeOf, syncHealthOf } from './file-health';

describe('excelAgeOf', () => {
  it('counts calendar days since the last save and flags more than the project allows', () => {
    expect(excelAgeOf('2026-12-08', '2026-12-17', 7)).toEqual({ days: 9, old: true });
    expect(excelAgeOf('2026-12-10', '2026-12-17', 7)).toEqual({ days: 7, old: false });
    expect(excelAgeOf('2026-12-08', '2026-12-17', 14)).toEqual({ days: 9, old: false });
  });

  it('is today for a file saved today, or by a computer whose clock is ahead', () => {
    expect(excelAgeOf('2026-12-17', '2026-12-17', 7)).toEqual({ days: 0, old: false });
    expect(excelAgeOf('2026-12-18', '2026-12-17', 7)).toEqual({ days: 0, old: false });
  });
});

describe('syncHealthOf', () => {
  const now = new Date('2026-12-17T10:00:00.000Z');
  const base = { signedIn: true, pollMinutes: 10, now };

  it('is late only after three missed intervals', () => {
    expect(syncHealthOf({ ...base, lastPollAt: '2026-12-17T09:30:00.000Z' })).toBe('OK');
    expect(syncHealthOf({ ...base, lastPollAt: '2026-12-17T09:29:59.000Z' })).toBe('LATE');
    expect(syncHealthOf({ ...base, pollMinutes: 60, lastPollAt: '2026-12-17T07:30:00.000Z' })).toBe('OK');
  });

  it('says first that nobody is signed in: no check can succeed until then', () => {
    expect(syncHealthOf({ ...base, signedIn: false, lastPollAt: '2026-12-17T09:59:00.000Z' })).toBe('SIGN_IN');
  });

  it('knows a sync that never ran', () => {
    expect(syncHealthOf({ ...base, lastPollAt: null })).toBe('NEVER');
  });
});
