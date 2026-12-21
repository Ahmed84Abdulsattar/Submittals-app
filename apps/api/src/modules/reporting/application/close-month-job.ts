import { DomainError, type IsoMonth } from '@innovo/domain';
import { Inject, Injectable, Logger, type OnModuleInit } from '@nestjs/common';
import { JOB_REGISTRY, defineJob, type JobRegistry } from '../../../platform/jobs';
import { MonthCloser } from './month-closer';

/** One project's month of the portfolio close: who asked for it travels with the job (the job runs as the system). */
export type CloseMonthJobData = {
  readonly projectId: string;
  readonly month: IsoMonth;
  readonly closedById: string;
};

/**
 * M4: the portfolio close is one job per project, so 100 projects no longer run inside one HTTP request. Sent with the
 * key `projectId:month`: one close of a project's month at a time. Consumed by the worker only (like every job).
 */
export const CloseMonthJob = defineJob<CloseMonthJobData>('reporting.close-month', { concurrency: 'one-active' });

export const closeMonthJobKey = ({ projectId, month }: Pick<CloseMonthJobData, 'projectId' | 'month'>): string => `${projectId}:${month}`;

/**
 * Closes the logs of the month that are still open, as `ClosePortfolioMonth` did in the request (`MonthCloser.closeOpen`:
 * one transaction, nothing to do when nothing is open any more). A business refusal (the project was archived or
 * deleted meanwhile, someone closed it first) ends the job: trying again would refuse again. Anything else is retried.
 */
@Injectable()
export class CloseMonthJobRegistration implements OnModuleInit {
  private readonly logger = new Logger('CloseMonth');

  constructor(
    @Inject(JOB_REGISTRY) private readonly registry: JobRegistry,
    @Inject(MonthCloser) private readonly closer: MonthCloser,
  ) {}

  onModuleInit(): void {
    this.registry.handle(CloseMonthJob, (data) => this.run(data));
  }

  async run({ projectId, month, closedById }: CloseMonthJobData): Promise<void> {
    try {
      const closed = await this.closer.closeOpen(projectId, { month, trigger: 'CLOSE', reason: null, closedById });
      if (closed.length > 0) this.logger.log(`${month} closed for project ${projectId}: ${closed.map((s) => s.logType).join(', ')}`);
    } catch (error) {
      if (!(error instanceof DomainError)) throw error;
      this.logger.warn(`${month} was not closed for project ${projectId}: ${error.message}`);
    }
  }
}
