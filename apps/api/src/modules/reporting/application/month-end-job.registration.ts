import { Inject, Injectable, Logger, type OnModuleInit } from '@nestjs/common';
import { JOB_REGISTRY, defineJob, type JobRegistry } from '../../../platform/jobs';
import { RunMonthEnd } from './run-month-end';

export const MonthEndJob = defineJob<Record<string, never>>('reporting.month-end', { concurrency: 'one-waiting-one-active' });

/**
 * Four times a day, not only on the 1st: a worker that was down that night still makes the drafts and freezes in time.
 * The dates come from the business clock, so the cron's own time zone does not matter.
 */
const MONTH_END_CRON = '20 */6 * * *';

@Injectable()
export class MonthEndJobRegistration implements OnModuleInit {
  private readonly logger = new Logger('MonthEnd');

  constructor(
    @Inject(JOB_REGISTRY) private readonly registry: JobRegistry,
    @Inject(RunMonthEnd) private readonly run: RunMonthEnd,
  ) {}

  onModuleInit(): void {
    this.registry.handle(MonthEndJob, async () => {
      const { drafted, frozen, failed } = await this.run.execute();
      if (drafted + frozen > 0) this.logger.log(`${drafted} draft(s) made, ${frozen} month(s) frozen automatically`);
      for (const { code, month, error } of failed)
        this.logger.error(`${code} ${month} was not frozen: ${error instanceof Error ? error.message : String(error)}`);
    });
    this.registry.schedule(MonthEndJob, MONTH_END_CRON, {});
  }
}
