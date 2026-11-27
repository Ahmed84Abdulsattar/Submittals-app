import { Inject, Injectable } from '@nestjs/common';
import { LOCKOUT_MINUTES, MAX_FAILED_LOGINS } from '@innovo/contracts';
import { CLOCK, type Clock } from '../../../platform/clock';
import {
  AccountLockedError,
  InvalidCredentialsError,
  NOT_LOCKED,
  afterFailure,
  isActive,
  isLocked,
  replayFailures,
  type Account,
  type LockoutPolicy,
} from '../domain';
import {
  ATTEMPT_LOG,
  PASSWORD_HASHER,
  USER_REPOSITORY,
  type AttemptLog,
  type PasswordHasher,
  type UserRepository,
} from './ports';

/** How far back an address without an account is replayed: a chain of failures each < lockMinutes apart. */
const REPLAY_HORIZON_MS = 24 * 60 * 60_000;

export const LOCKOUT_POLICY: LockoutPolicy = {
  maxFailures: MAX_FAILED_LOGINS,
  lockMinutes: LOCKOUT_MINUTES,
};

/**
 * The one place that checks a password and keeps the failed-attempt counter (ADR-0013). Login and change-password
 * share it, so a wrong current password counts like a wrong login password. An address without an account takes the
 * same path (a hash is still compared) and answers the same way: no account enumeration.
 */
@Injectable()
export class CredentialGuard {
  constructor(
    @Inject(USER_REPOSITORY) private readonly users: UserRepository,
    @Inject(ATTEMPT_LOG) private readonly attempts: AttemptLog,
    @Inject(PASSWORD_HASHER) private readonly hasher: PasswordHasher,
    @Inject(CLOCK) private readonly clock: Clock,
  ) {}

  /** Returns the account when the password is right and the account may sign in; throws otherwise. */
  async verify(
    email: string,
    account: Account | null,
    password: string,
    ip: string | null,
  ): Promise<Account> {
    const now = this.clock.now();
    const hash = account?.passwordHash ?? (await this.hasher.dummyHash());
    const matches = await this.hasher.verify(password, hash);
    if (await this.locked(email, account, now)) {
      await this.record(email, account, false, 'LOCKED', ip, now);
      throw new AccountLockedError(LOCKOUT_POLICY.lockMinutes);
    }
    if (account === null || !isActive(account) || !matches) {
      await this.fail(email, account, ip, now);
      throw new InvalidCredentialsError();
    }
    if (account.lock.failedCount > 0 || account.lock.lockedUntil !== null)
      await this.users.saveLock(account.id, NOT_LOCKED);
    await this.record(email, account, true, null, ip, now);
    return account;
  }

  /**
   * Known and unknown addresses follow the same rule with one attempt-log read each (security review L1): an account keeps its
   * state on the user row; an address without one is replayed from its recent failures.
   */
  private async locked(email: string, account: Account | null, now: Date): Promise<boolean> {
    if (account !== null) return isLocked(account.lock, now);
    const failures = await this.attempts.failureTimes(email, new Date(now.getTime() - REPLAY_HORIZON_MS));
    return isLocked(replayFailures(failures, LOCKOUT_POLICY), now);
  }

  /** The last counted failure of the address within the lock window, or null (then the count starts afresh). */
  private async previousFailure(email: string, now: Date): Promise<Date | null> {
    const failures = await this.attempts.failureTimes(email, new Date(now.getTime() - LOCKOUT_POLICY.lockMinutes * 60_000));
    return failures.at(-1) ?? null;
  }

  private async fail(
    email: string,
    account: Account | null,
    ip: string | null,
    now: Date,
  ): Promise<void> {
    if (account !== null) {
      const previous = await this.previousFailure(email, now);
      await this.users.saveLock(account.id, afterFailure(account.lock, now, LOCKOUT_POLICY, previous));
    } else {
      // Same read as the account path, so both take the same time.
      await this.previousFailure(email, now);
    }
    const reason = account === null ? 'UNKNOWN_EMAIL' : isActive(account) ? 'WRONG_PASSWORD' : 'DISABLED';
    await this.record(email, account, false, reason, ip, now);
  }

  private record(
    email: string,
    account: Account | null,
    succeeded: boolean,
    reason: string | null,
    ip: string | null,
    at: Date,
  ): Promise<void> {
    return this.attempts.record({ email, userId: account?.id ?? null, succeeded, reason, ip, at });
  }
}
