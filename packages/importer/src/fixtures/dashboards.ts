import type { DashboardValues } from '@innovo/domain';
import type { LogType } from '../unified/profile';

/**
 * What Excel's own Dashboard sheet shows for the three sample logs. Excel counts every row with a Ref, the incomplete ones
 * too, which the app holds for review (D33): so the Material sample agrees, and the two synthetic logs differ until their held
 * rows are accepted.
 */
export const SAMPLE_DASHBOARDS: Readonly<Record<LogType, DashboardValues>> = {
  MS: { total: 40, approved: 25, underReview: 3, reviseOrRejected: 3, overdue: 2, approvalRate: 25 / 40 },
  SD: { total: 34, approved: 13, underReview: 9, reviseOrRejected: 3, overdue: 5, approvalRate: 13 / 34 },
  AB: { total: 14, approved: 4, underReview: 4, reviseOrRejected: 2, overdue: 2, approvalRate: 4 / 14 },
};
