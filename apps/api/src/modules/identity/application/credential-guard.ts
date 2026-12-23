import { Inject, Injectable } from '@nestjs/common';
import { LOCKOUT_MINUTES, MAX_FAILED_LOGINS } from '@innovo/contracts';
import { CLOCK, type Clock } from '../../../platform/clock';
import { UNIT_OF_WORK, type UnitOfWork } from '../../../platform/persistence';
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

/** An id no account has: an address without an account makes the same row-lock read as one with an account. */
const NO_ACCOUNT_ID = '00000000-0000-0000-0000-000000000000';

/** The last counted failure within the lock window, or null (then the count starts afresh); `failures` is oldest first. */
function previousFailure(failures: readonly Date[], now: Date): Date | null {
  const last = failures.at(-1);
  return last !== undefined && last.getTime() >= now.getTime() - LOCKOUT_POLICY.lockMinutes * 60_000 ? last : null;
}

/** The outcome decided inside the transaction; the error is thrown after the commit, so the failure stays recorded. */
type Decision =
  | { readonly kind: 'SIGNED_IN'; readonly account: Account }
  | { readonly kind: 'LOCKED' }
  | { readonly kind: 'INVALID' };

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
    @Inject(UNIT_OF_WORK) private readonly unitOfWork: UnitOfWork,
  ) {}

  /**
   * Returns the account when the password is right and the account may sign in; throws otherwise. The slow hash runs
   * first, outside any transaction; then the lock decision runs in one transaction on the account row re-read and locked
   * (`FOR UPDATE`), so parallel attempts on one account take turns and each counts on top of the one before.
   */
  async verify(
    email: string,
    found: Account | null,
    password: string,
    ip: string | null,
  ): Promise<Account> {
    const hash = found?.passwordHash ?? (await this.hasher.dummyHash());
    const matchedHash = (await this.hasher.verify(password, hash)) ? hash : null;
    const now = this.clock.now();
    const decision = await this.unitOfWork.run(() => this.decide(email, found?.id ?? NO_ACCOUNT_ID, matchedHash, ip, now));
    if (decision.kind === 'LOCKED') throw new AccountLockedError(LOCKOUT_POLICY.lockMinutes);
    if (decision.kind === 'INVALID') throw new InvalidCredentialsError();
    return decision.account;
  }

  private async decide(
    email: string,
    accountId: string,
    matchedHash: string | null,
    ip: string | null,
    now: Date,
  ): Promise<Decision> {
    // Both paths make the same calls in the same order (lock, row, attempt log, then one write and the log entry), so
    // neither the time nor the answer tells a known address from an unknown one.
    const account = await this.users.lockForSignIn(accountId, email);
    const failures = await this.attempts.failureTimes(email, new Date(now.getTime() - REPLAY_HORIZON_MS));
    if (this.locked(account, failures, now)) {
      await this.record(email, account, false, 'LOCKED', ip, now);
      return { kind: 'LOCKED' };
    }
    // Checked against the hash read before the lock: a password changed in the meantime is no match.
    const matches = account !== null && matchedHash !== null && account.passwordHash === matchedHash;
    if (account === null || !isActive(account) || !matches) {
      await this.fail(email, account, failures, ip, now);
      return { kind: 'INVALID' };
    }
    if (account.lock.failedCount > 0 || account.lock.lockedUntil !== null)
      await this.users.saveLock(account.id, NOT_LOCKED);
    await this.record(email, account, true, null, ip, now);
    return { kind: 'SIGNED_IN', account };
  }

  /**
   * Known and unknown addresses follow the same rule from the one attempt-log read: an account keeps its state on
   * the user row; an address without one is replayed from its recent failures.
   */
  private locked(account: Account | null, failures: readonly Date[], now: Date): boolean {
    if (account !== null) return isLocked(account.lock, now);
    return isLocked(replayFailures(failures, LOCKOUT_POLICY), now);
  }

  private async fail(
    email: string,
    account: Account | null,
    failures: readonly Date[],
    ip: string | null,
    now: Date,
  ): Promise<void> {
    // The same write on both paths; an address without an account writes to an id no account has (changes nothing).
    if (account !== null)
      await this.users.saveLock(account.id, afterFailure(account.lock, now, LOCKOUT_POLICY, previousFailure(failures, now)));
    else await this.users.saveLock(NO_ACCOUNT_ID, NOT_LOCKED);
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
