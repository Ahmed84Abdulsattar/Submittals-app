import { describe, expect, it } from 'vitest';
import { overdueAgeOf } from './register-flags';

describe('overdueAgeOf', () => {
  it('asks nothing without an overdue flag or bound', () => {
    expect(overdueAgeOf({})).toBeNull();
    expect(overdueAgeOf({ overdue: false, lateVsPlan: true })).toBeNull();
  });

  it('starts at one day and is open-ended unless bounded', () => {
    expect(overdueAgeOf({ overdue: true })).toEqual({ from: 1, to: null });
    expect(overdueAgeOf({ overdueMin: 8 })).toEqual({ from: 8, to: null });
    expect(overdueAgeOf({ overdueMax: 7 })).toEqual({ from: 1, to: 7 });
    expect(overdueAgeOf({ overdue: false, overdueMin: 15, overdueMax: 30 })).toEqual({ from: 15, to: 30 });
  });
});
