import { DomainError } from '@innovo/domain';
import { Inject, Injectable, Logger, type OnModuleInit } from '@nestjs/common';
import { JOB_REGISTRY, type JobHandler, type JobRegistry } from '../../../platform/jobs';
import { CloseMonthJob, MONTH_END_CRON, MonthEndJob, type CloseMonthJobData } from './jobs';
import { MonthCloser } from './month-closer';
import { RunMonthEnd } from './run-month-end';

/**
 * Closes the logs of the month that are still open (`MonthCloser.closeOpen`: one transaction, nothing to do when nothing
 * is open any more). A business refusal (the project was archived or deleted meanwhile, someone closed it first) ends
 * the job: trying again would refuse again. Anything else is retried.
 */
export const closeMonthHandler =
  (closer: MonthCloser, logger = new Logger('CloseMonth')): JobHandler<CloseMonthJobData> =>
  async ({ projectId, month, closedById }) => {
    try {
      const closed = await closer.closeOpen(projectId, { month, trigger: 'CLOSE', reason: null, closedById });
      if (closed.length > 0) logger.log(`${month} closed for project ${projectId}: ${closed.map((s) => s.logType).join(', ')}`);
    } catch (error) {
      if (!(error instanceof DomainError)) throw error;
      logger.warn(`${month} was not closed for project ${projectId}: ${error.message}`);
    }
  };

/** Registers the handlers and schedules of `reporting` (API and worker both collect them; only the worker runs them). */
@Injectable()
export class ReportingJobsRegistration implements OnModuleInit {
  private readonly logger = new Logger('MonthEnd');

  constructor(
    @Inject(JOB_REGISTRY) private readonly registry: JobRegistry,
    @Inject(MonthCloser) private readonly closer: MonthCloser,
    @Inject(RunMonthEnd) private readonly monthEnd: RunMonthEnd,
  ) {}

  onModuleInit(): void {
    this.registry.handle(CloseMonthJob, closeMonthHandler(this.closer));
    this.registry.handle(MonthEndJob, async () => {
      const { drafted, frozen, failed } = await this.monthEnd.execute();
      if (drafted + frozen > 0) this.logger.log(`${drafted} draft(s) made, ${frozen} month(s) frozen automatically`);
      for (const { code, month, error } of failed)
        this.logger.error(`${code} ${month} was not frozen: ${error instanceof Error ? error.message : String(error)}`);
    });
    this.registry.schedule(MonthEndJob, MONTH_END_CRON, {});
  }
}
