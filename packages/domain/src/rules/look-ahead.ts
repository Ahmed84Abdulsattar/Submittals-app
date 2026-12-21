import type { Status } from '../codes';
import { daysBetween, type IsoDate } from '../dates';

/** What comes next for a submittal: we submit it, or the consultant returns it. */
export type NextStepKind = 'SUBMIT' | 'RETURN';

export interface NextStep {
  readonly kind: NextStepKind;
  /** Days from the report date to the step's date: 0 = today, negative = that date has passed. */
  readonly inDays: number;
}

/** The look-ahead windows: the next two or four weeks, today included. */
export type LookAhead = 'SUBMIT_14' | 'SUBMIT_28' | 'RETURN_14' | 'RETURN_28';

const WINDOWS: Readonly<Record<LookAhead, { kind: NextStepKind; days: number }>> = {
  SUBMIT_14: { kind: 'SUBMIT', days: 14 },
  SUBMIT_28: { kind: 'SUBMIT', days: 28 },
  RETURN_14: { kind: 'RETURN', days: 14 },
  RETURN_28: { kind: 'RETURN', days: 28 },
};

/** Every look-ahead window, in a fixed order. */
export const LOOK_AHEADS: readonly LookAhead[] = ['SUBMIT_14', 'SUBMIT_28', 'RETURN_14', 'RETURN_28'];

/**
 * Not submitted (NS): its planned date. With the consultant (UR): its due date, also when that date has passed but the
 * Excel, saved before it, does not count the row as overdue yet. Nothing for any other status.
 */
export function nextStepOf(
  status: Status | null,
  dates: { readonly plannedSubmissionDate: IsoDate | null; readonly dueDate: IsoDate | null; readonly overdue: boolean },
  today: IsoDate,
): NextStep | null {
  if (status === 'NS' && dates.plannedSubmissionDate !== null)
    return { kind: 'SUBMIT', inDays: daysBetween(today, dates.plannedSubmissionDate) };
  if (status !== 'UR' || dates.dueDate === null) return null;
  const inDays = daysBetween(today, dates.dueDate);
  return inDays < 0 && dates.overdue ? null : { kind: 'RETURN', inDays };
}

/** True when the step falls in the window. A planned date that has passed is late, not ahead: it is never in it. */
export function isAhead(step: NextStep | null, window: LookAhead): boolean {
  const { kind, days } = WINDOWS[window];
  return step !== null && step.kind === kind && (step.inDays >= 0 || kind === 'RETURN') && step.inDays <= days;
}
