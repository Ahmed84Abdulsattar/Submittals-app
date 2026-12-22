import { Inject, Injectable, Logger, type OnModuleInit } from '@nestjs/common';
import { JOB_REGISTRY, type JobRegistry } from '../../../platform/jobs';
import { PRUNE_SIGN_IN_HISTORY_CRON, PruneSignInHistoryJob } from './jobs';
import { PruneSignInHistory } from './sign-in-history';

/** Registers the handlers and schedules of `identity` (API and worker both collect them; only the worker runs them). */
@Injectable()
export class IdentityJobsRegistration implements OnModuleInit {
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
    this.registry.schedule(PruneSignInHistoryJob, PRUNE_SIGN_IN_HISTORY_CRON, {});
  }
}
