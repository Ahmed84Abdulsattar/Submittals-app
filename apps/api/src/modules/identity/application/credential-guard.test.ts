import { describe, expect, it } from 'vitest';
import { ImmediateUnitOfWork } from '../../../platform/persistence/testing';
import type { Clock } from '../../../platform/clock';
import { AccountLockedError, InvalidCredentialsError } from '../domain';
import { CredentialGuard } from './credential-guard';
import { FakeAttempts, FakeUsers, fakeHasher } from './identity.fakes.fixture';
import type { UnitOfWork } from '../../../platform/persistence';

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

describe('CredentialGuard lockout without enumeration', () => {
  it('does the same database work for an unknown address as for a real one, writing to an id no account has', async () => {
    const users = new FakeUsers();
    const real = users.add({ email: 'real@innovogroup.com' });
    const attempts = new FakeAttempts();
    const calls: string[] = [];
    const saves: string[] = [];
    const [save, lock, times, record] = [users.saveLock, users.lockForSignIn, attempts.failureTimes, attempts.record];
    users.saveLock = async (id, state) => (calls.push('save'), saves.push(id), save(id, state));
    users.lockForSignIn = async (id) => (calls.push('lock'), lock(id));
    attempts.failureTimes = async (email, since) => (calls.push('log'), times(email, since));
    attempts.record = async (entry) => (calls.push('record'), record(entry));
    const guard = new CredentialGuard(users, attempts, fakeHasher, new StepClock(new Date('2026-11-17T10:00:00Z')), new ImmediateUnitOfWork());
    const trace = async (email: string) => {
      calls.length = 0;
      await outcome(guard, users, email);
      return [...calls];
    };
    const known = await trace('real@innovogroup.com');
    expect(known).toEqual(['lock', 'log', 'save', 'record']);
    expect(await trace('ghost@innovogroup.com')).toEqual(known);
    expect(saves).toEqual([real.id, '00000000-0000-0000-0000-000000000000']);
    expect(await users.findByEmail('ghost@innovogroup.com')).toBeNull();
  });

  it('answers a real account and an unknown address the same at every step, whatever the pace', async () => {
    for (const gapMinutes of [0, 4, 14, 16]) {
      const users = new FakeUsers();
      users.add({ email: 'real@innovogroup.com' });
      const clock = new StepClock(new Date('2026-11-17T10:00:00Z'));
      const guard = new CredentialGuard(users, new FakeAttempts(), fakeHasher, clock, new ImmediateUnitOfWork());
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
    const guard = new CredentialGuard(users, new FakeAttempts(), fakeHasher, clock, new ImmediateUnitOfWork());
    const answers: string[] = [];
    for (let i = 0; i < 6; i += 1) answers.push(await outcome(guard, users, 'real@innovogroup.com'));
    expect(answers).toEqual(['401', '401', '401', '401', '401', '423']);
    clock.advance(16);
    expect(await outcome(guard, users, 'real@innovogroup.com')).toBe('401');
  });
});

/** Runs one unit of work at a time, as transactions waiting for the same locked account row do. */
class SerialUnitOfWork implements UnitOfWork {
  private tail: Promise<unknown> = Promise.resolve();
  run<T>(work: () => Promise<T>): Promise<T> {
    const result = this.tail.then(work);
    this.tail = result.catch(() => undefined);
    return result;
  }
}

describe('CredentialGuard under parallel attempts on one account', () => {
  it('counts every attempt: of 20 parallel wrong passwords at most 5 answer 401, the rest 423', async () => {
    const users = new FakeUsers();
    const account = users.add({ email: 'real@innovogroup.com' });
    const clock = new StepClock(new Date('2026-11-17T10:00:00Z'));
    const guard = new CredentialGuard(users, new FakeAttempts(), fakeHasher, clock, new SerialUnitOfWork());
    // Each attempt reads the account first, then waits for the hash: all of them read a count of 0.
    const answers = await Promise.all(Array.from({ length: 20 }, () => outcome(guard, users, 'real@innovogroup.com')));
    expect(answers.filter((a) => a === '401')).toHaveLength(5);
    expect(answers.filter((a) => a === '423')).toHaveLength(15);
    expect((await users.findById(account.id))?.lock.failedCount).toBe(5);
  });

  it('a password changed while the hash ran is no match', async () => {
    const users = new FakeUsers();
    const account = users.add({ email: 'real@innovogroup.com', passwordHash: 'hash:old-password' });
    const clock = new StepClock(new Date('2026-11-17T10:00:00Z'));
    const changedMeanwhile: UnitOfWork = {
      run: async (work) => {
        await users.setPassword(account.id, 'hash:new-password', false);
        return work();
      },
    };
    const guard = new CredentialGuard(users, new FakeAttempts(), fakeHasher, clock, changedMeanwhile);
    await expect(guard.verify(account.email, account, 'old-password', null)).rejects.toBeInstanceOf(InvalidCredentialsError);
  });
});
