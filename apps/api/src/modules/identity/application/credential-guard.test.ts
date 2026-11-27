import { describe, expect, it } from 'vitest';
import type { Clock } from '../../../platform/clock';
import { AccountLockedError, InvalidCredentialsError } from '../domain';
import { CredentialGuard } from './credential-guard';
import { FakeAttempts, FakeUsers, fakeHasher } from './identity.fakes.fixture';

/** A clock the test moves by hand. */
class StepClock implements Clock {
  constructor(private at: Date) {}
  now = () => this.at;
  today = () => this.at.toISOString().slice(0, 10);
  advance(minutes: number): void {
    this.at = new Date(this.at.getTime() + minutes * 60_000);
  }
}

/** What a wrong-password attempt answers: 401 (wrong) or 423 (locked). */
async function outcome(guard: CredentialGuard, users: FakeUsers, email: string): Promise<'401' | '423'> {
  try {
    await guard.verify(email, await users.findByEmail(email), 'wrong-password', '203.0.113.9');
  } catch (error) {
    if (error instanceof AccountLockedError) return '423';
    if (error instanceof InvalidCredentialsError) return '401';
    throw error;
  }
  throw new Error('a wrong password was accepted');
}

describe('CredentialGuard lockout without enumeration (security review L1)', () => {
  it('answers a real account and an unknown address the same at every step, whatever the pace', async () => {
    for (const gapMinutes of [0, 4, 14, 16]) {
      const users = new FakeUsers();
      users.add({ email: 'real@innovogroup.com' });
      const clock = new StepClock(new Date('2026-11-17T10:00:00Z'));
      const guard = new CredentialGuard(users, new FakeAttempts(), fakeHasher, clock);
      const real: string[] = [];
      const ghost: string[] = [];
      for (let i = 0; i < 9; i += 1) {
        real.push(await outcome(guard, users, 'real@innovogroup.com'));
        ghost.push(await outcome(guard, users, 'ghost@innovogroup.com'));
        clock.advance(gapMinutes);
      }
      expect(ghost, `gap ${gapMinutes} min`).toEqual(real);
    }
  });

  it('still locks after five quick failures and unlocks after the lock time', async () => {
    const users = new FakeUsers();
    users.add({ email: 'real@innovogroup.com' });
    const clock = new StepClock(new Date('2026-11-17T10:00:00Z'));
    const guard = new CredentialGuard(users, new FakeAttempts(), fakeHasher, clock);
    const answers: string[] = [];
    for (let i = 0; i < 6; i += 1) answers.push(await outcome(guard, users, 'real@innovogroup.com'));
    expect(answers).toEqual(['401', '401', '401', '401', '401', '423']);
    clock.advance(16);
    expect(await outcome(guard, users, 'real@innovogroup.com')).toBe('401');
  });
});
