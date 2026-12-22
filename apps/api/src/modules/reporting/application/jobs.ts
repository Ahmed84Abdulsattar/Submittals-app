import type { IsoMonth } from '@innovo/domain';
import { defineJob } from '../../../platform/jobs';

/** The jobs of `reporting` and their schedules (ADR-0014). Handlers: jobs.registration.ts. */

/** One project's month of the portfolio close: who asked for it travels with the job (the job runs as the system). */
export type CloseMonthJobData = {
  readonly projectId: string;
  readonly month: IsoMonth;
  readonly closedById: string;
};

/**
 * The portfolio close is one job per project, so 100 projects do not run inside one HTTP request. Sent with the key
 * `projectId:month`: one close of a project's month at a time. Consumed by the worker only (like every job).
 */
export const CloseMonthJob = defineJob<CloseMonthJobData>('reporting.close-month', { concurrency: 'one-active' });

export const closeMonthJobKey = ({ projectId, month }: Pick<CloseMonthJobData, 'projectId' | 'month'>): string =>
  `${projectId}:${month}`;

/** Drafts the month that ended and freezes the drafts nobody confirmed in time (ADR-0010 A4). */
export const MonthEndJob = defineJob<Record<string, never>>('reporting.month-end', {
  concurrency: 'one-waiting-one-active',
});

/**
 * Four times a day, not only on the 1st: a worker that was down that night still makes the drafts and freezes in time.
 * The dates come from the business clock, so the cron's own time zone does not matter.
 */
export const MONTH_END_CRON = '20 */6 * * *';
