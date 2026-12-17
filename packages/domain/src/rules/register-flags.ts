import type { EvaluatedRow } from '../evaluate/types';
import { isAhead, type LookAhead } from './look-ahead';
import { isOverdueWithin } from './overdue-age';

/** The register filters that ask something of a row, next to its dimensions, status and dates. */
export interface RegisterFlags {
  readonly overdue?: boolean | undefined;
  readonly overdueMin?: number | undefined;
  readonly overdueMax?: number | undefined;
  readonly lateVsPlan?: boolean | undefined;
  /** Rejected in two or more revisions. */
  readonly rejectedTwice?: boolean | undefined;
  readonly lookAhead?: LookAhead | undefined;
}

/** True when the row answers every question asked. Each counts what the figure of the same name counts. */
export function matchesFlags(e: EvaluatedRow, flags: RegisterFlags): boolean {
  const { overdueMin, overdueMax } = flags;
  const overdue = flags.overdue === true || overdueMin !== undefined || overdueMax !== undefined;
  return (
    (!overdue || isOverdueWithin(e, { from: overdueMin ?? 1, to: overdueMax ?? null })) &&
    (flags.lateVsPlan !== true || e.lateVsPlan) &&
    (flags.rejectedTwice !== true || e.rejections >= 2) &&
    (flags.lookAhead === undefined || isAhead(e.nextStep, flags.lookAhead))
  );
}
