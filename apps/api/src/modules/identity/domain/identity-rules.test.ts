import { describe, expect, it } from 'vitest';
import { hasAllowedDomain, normaliseEmail } from './email';
import { NOT_LOCKED, afterFailure, isLocked, replayFailures } from './lockout';
import { patchEndsSessions, patchRemovesAdmin } from './session-effects';

const policy = { maxFailures: 5, lockMinutes: 15 };
const now = new Date('2026-11-17T10:00:00Z');

describe('email rules', () => {
  it('normalises case and whitespace', () => {
    expect(normaliseEmail('  Nadia.New@InnovoGroup.com ')).toBe('nadia.new@innovogroup.com');
  });

  it('accepts only the allowed domain, case-insensitively, and not a look-alike suffix', () => {
    expect(hasAllowedDomain('a@INNOVOGROUP.com', 'innovogroup.com')).toBe(true);
    expect(hasAllowedDomain('a@innovogroup.com', 'InnovoGroup.com')).toBe(true);
    expect(hasAllowedDomain('a@gmail.com', 'innovogroup.com')).toBe(false);
    expect(hasAllowedDomain('a@evilinnovogroup.com', 'innovogroup.com')).toBe(false);
    expect(hasAllowedDomain('a@innovogroup.com.evil.io', 'innovogroup.com')).toBe(false);
  });
});

describe('lockout', () => {
  const minutes = (n: number) => new Date(now.getTime() + n * 60_000);

  it('counts failures and locks on the fifth', () => {
    let state = NOT_LOCKED;
    let previous: Date | null = null;
    for (let i = 1; i <= 4; i += 1) {
      state = afterFailure(state, now, policy, previous);
      previous = now;
      expect(state).toEqual({ failedCount: i, lockedUntil: null });
      expect(isLocked(state, now)).toBe(false);
    }
    state = afterFailure(state, now, policy, previous);
    expect(state.failedCount).toBe(5);
    expect(state.lockedUntil).toEqual(new Date('2026-11-17T10:15:00Z'));
    expect(isLocked(state, now)).toBe(true);
  });

  it('unlocks after the lock time and then starts counting again', () => {
    const locked = { failedCount: 5, lockedUntil: new Date('2026-11-17T10:15:00Z') };
    const later = new Date('2026-11-17T10:15:01Z');
    expect(isLocked(locked, later)).toBe(false);
    expect(afterFailure(locked, later, policy, now)).toEqual({ failedCount: 1, lockedUntil: null });
  });

  it('starts a fresh count when the previous failure is older than the lock window (security review L1)', () => {
    const four = { failedCount: 4, lockedUntil: null };
    expect(afterFailure(four, minutes(16), policy, now)).toEqual({ failedCount: 1, lockedUntil: null });
    expect(afterFailure(four, minutes(10), policy, now).failedCount).toBe(5);
    expect(afterFailure(four, minutes(10), policy, null).failedCount).toBe(1);
  });

  it('locks an address without an account at exactly the same moments as an account', () => {
    for (const gap of [0, 1, 4, 14, 16]) {
      const times = Array.from({ length: 7 }, (_, i) => minutes(i * gap));
      let account = NOT_LOCKED;
      let previous: Date | null = null;
      const counted: Date[] = [];
      for (const at of times) {
        expect(isLocked(replayFailures(counted, policy), at), `gap ${gap} at ${at.toISOString()}`).toBe(isLocked(account, at));
        if (isLocked(account, at)) continue; // refused while locked: recorded as LOCKED, not counted
        account = afterFailure(account, at, policy, previous);
        previous = at;
        counted.push(at);
      }
    }
  });
});

describe('admin protection', () => {
  const admin = { role: 'ADMIN', status: 'ACTIVE' } as const;

  it('detects a patch that removes an active admin', () => {
    expect(patchRemovesAdmin(admin, { status: 'DISABLED' })).toBe(true);
    expect(patchRemovesAdmin(admin, { role: 'VIEWER' })).toBe(true);
    expect(patchRemovesAdmin(admin, { name: 'New' })).toBe(false);
    expect(patchRemovesAdmin(admin, { role: 'ADMIN' })).toBe(false);
    expect(patchRemovesAdmin({ role: 'VIEWER', status: 'ACTIVE' }, { status: 'DISABLED' })).toBe(false);
  });

  it('ends sessions only on a real role or status change', () => {
    expect(patchEndsSessions(admin, { name: 'X' })).toBe(false);
    expect(patchEndsSessions(admin, { role: 'ADMIN', status: 'ACTIVE' })).toBe(false);
    expect(patchEndsSessions(admin, { role: 'VIEWER' })).toBe(true);
    expect(patchEndsSessions(admin, { status: 'DISABLED' })).toBe(true);
  });
});
