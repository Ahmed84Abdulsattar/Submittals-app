import { Inject, Injectable } from '@nestjs/common';
import { CLOCK, DAY_MS, type Clock } from '../../../platform/clock';

/** A session that ended (signed out, expired) this long ago answers no question any more. */
const ENDED_SESSION_DAYS = 30;
/** Sign-in attempts hold an e-mail and an IP address: kept for a security review, not for ever. */
const ATTEMPT_DAYS = 90;

export interface SignInHistory {
  /** Deletes the sessions that expired or were ended before `before`; returns how many. */
  deleteSessionsEndedBefore(before: Date): Promise<number>;
  deleteAttemptsBefore(before: Date): Promise<number>;
}
export const SIGN_IN_HISTORY = Symbol('SIGN_IN_HISTORY');

/** Forgets old sessions and sign-in attempts. The audit log, which says who changed what, is never touched. */
@Injectable()
export class PruneSignInHistory {
  constructor(
    @Inject(SIGN_IN_HISTORY) private readonly history: SignInHistory,
    @Inject(CLOCK) private readonly clock: Clock,
  ) {}

  async execute(): Promise<{ sessions: number; attempts: number }> {
    const now = this.clock.now().getTime();
    const daysAgo = (days: number): Date => new Date(now - days * DAY_MS);
    return {
      sessions: await this.history.deleteSessionsEndedBefore(daysAgo(ENDED_SESSION_DAYS)),
      attempts: await this.history.deleteAttemptsBefore(daysAgo(ATTEMPT_DAYS)),
    };
  }
}
