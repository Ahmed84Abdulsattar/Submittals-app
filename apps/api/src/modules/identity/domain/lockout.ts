import type { LockState } from './account';

/** Lockout rule of ADR-0013: `maxFailures` failures in a row lock for `lockMinutes`. Numbers come from the contract. */
export interface LockoutPolicy {
  readonly maxFailures: number;
  readonly lockMinutes: number;
}

export const NOT_LOCKED: LockState = { failedCount: 0, lockedUntil: null };

export const isLocked = (state: LockState, now: Date): boolean =>
  state.lockedUntil !== null && state.lockedUntil.getTime() > now.getTime();

/**
 * The state after one more failure. A lock that has expired, or a count whose previous failure is older than
 * `lockMinutes` (or not on record), starts a fresh count; reaching the limit sets the lock. The failure that triggers
 * the lock still answers "wrong password"; the next attempt answers "locked".
 * `previousFailureAt`: the last counted failure of the same address (attempts refused while locked do not count).
 */
export function afterFailure(
  state: LockState,
  now: Date,
  policy: LockoutPolicy,
  previousFailureAt: Date | null,
): LockState {
  const expired = state.lockedUntil !== null && !isLocked(state, now);
  const windowMs = policy.lockMinutes * 60_000;
  const stale = previousFailureAt === null || now.getTime() - previousFailureAt.getTime() > windowMs;
  const failedCount = (expired || stale ? 0 : state.failedCount) + 1;
  const locks = failedCount >= policy.maxFailures;
  return {
    failedCount,
    lockedUntil: locks ? new Date(now.getTime() + windowMs) : null,
  };
}

/**
 * The lock state of an address WITHOUT an account, replayed from its counted failures (oldest first) with exactly the
 * account rule, so an unknown e-mail locks and unlocks at the same moments as a real one (security review L1: no enumeration).
 */
export function replayFailures(failures: readonly Date[], policy: LockoutPolicy): LockState {
  let state = NOT_LOCKED;
  let previous: Date | null = null;
  for (const at of failures) {
    if (isLocked(state, at)) continue;
    state = afterFailure(state, at, policy, previous);
    previous = at;
  }
  return state;
}
