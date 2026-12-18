import { Inject, Injectable, Logger, type OnModuleInit } from '@nestjs/common';
import { CLOCK, type Clock } from '../../../platform/clock';
import { JOB_REGISTRY, defineJob, type JobRegistry } from '../../../platform/jobs';

/** How long the row warnings and skipped rows of a replaced or refused file stay. */
const KEEP_DAYS = 30;
const DAY_MS = 86_400_000;

export interface RunDetails {
  /** Deletes the row warnings and skipped rows of runs finished before `before` whose file is not in use; returns how many. */
  deleteOfReplacedFiles(before: Date): Promise<number>;
}
export const RUN_DETAILS = Symbol('RUN_DETAILS');

/**
 * Every new version of a log writes its own list of row warnings, so the lists of files long replaced grow without end.
 * The sync itself (who, when, how many rows and warnings) and the decisions on review rows stay; using an old file again
 * reads it again and writes its list anew.
 */
@Injectable()
export class PruneRunDetails {
  constructor(
    @Inject(RUN_DETAILS) private readonly details: RunDetails,
    @Inject(CLOCK) private readonly clock: Clock,
  ) {}

  execute(): Promise<number> {
    return this.details.deleteOfReplacedFiles(new Date(this.clock.now().getTime() - KEEP_DAYS * DAY_MS));
  }
}

export const PruneRunDetailsJob = defineJob<Record<string, never>>('importing.prune-run-details', {
  concurrency: 'one-waiting-one-active',
});
const PRUNE_CRON = '10 3 * * *';

@Injectable()
export class PruneRunDetailsRegistration implements OnModuleInit {
  private readonly logger = new Logger('PruneRunDetails');

  constructor(
    @Inject(JOB_REGISTRY) private readonly registry: JobRegistry,
    @Inject(PruneRunDetails) private readonly prune: PruneRunDetails,
  ) {}

  onModuleInit(): void {
    this.registry.handle(PruneRunDetailsJob, async () => {
      const deleted = await this.prune.execute();
      if (deleted > 0) this.logger.log(`${deleted} row warnings of replaced files deleted`);
    });
    this.registry.schedule(PruneRunDetailsJob, PRUNE_CRON, {});
  }
}
