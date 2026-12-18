import { Inject, Injectable, Logger, type OnModuleInit } from '@nestjs/common';
import { CLOCK, type Clock } from '../../../platform/clock';
import { JOB_REGISTRY, defineJob, type JobRegistry } from '../../../platform/jobs';

/** A session that ended (signed out, expired) this long ago answers no question any more. */
const ENDED_SESSION_DAYS = 30;
/** Sign-in attempts hold an e-mail and an IP address: kept for a security review, not for ever. */
const ATTEMPT_DAYS = 90;
const DAY_MS = 86_400_000;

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

export const PruneSignInHistoryJob = defineJob<Record<string, never>>('identity.prune-sign-in-history', {
  concurrency: 'one-waiting-one-active',
});
const PRUNE_CRON = '10 2 * * *';

@Injectable()
export class PruneSignInHistoryRegistration implements OnModuleInit {
  private readonly logger = new Logger('PruneSignInHistory');

  constructor(
    @Inject(JOB_REGISTRY) private readonly registry: JobRegistry,
    @Inject(PruneSignInHistory) private readonly prune: PruneSignInHistory,
  ) {}

  onModuleInit(): void {
    this.registry.handle(PruneSignInHistoryJob, async () => {
      const { sessions, attempts } = await this.prune.execute();
      if (sessions + attempts > 0) this.logger.log(`Forgot ${sessions} ended sessions and ${attempts} sign-in attempts`);
    });
    this.registry.schedule(PruneSignInHistoryJob, PRUNE_CRON, {});
  }
}
