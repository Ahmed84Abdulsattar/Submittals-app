import type { LogType } from '@innovo/domain';
import { defineEvent } from '../../../platform/events';

/**
 * Published events of `reporting` (ADR-0010, ADR-0014). Owner: backend-engineer (be-reporting). Payloads may gain
 * fields (additive); renaming or removing a field needs the architect's approval.
 */

/** An admin closed (or re-closed) a month for one project + log type: a new frozen snapshot version exists. */
export type MonthClosedPayload = {
  readonly projectId: string;
  readonly logType: LogType;
  /** `YYYY-MM`. */
  readonly month: string;
  readonly version: number;
  readonly closedBy: string;
  readonly reclose: boolean;
};

export const MonthClosed = defineEvent<MonthClosedPayload>('reporting.MonthClosed');

