import type { MonthState } from '@innovo/ui';
import type { MonthStatus } from '@innovo/contracts';

/** The tag state of a month in the list (the state itself comes from the API). */
export function tagState(month: MonthStatus): MonthState {
  if (month.state === 'LIVE') return { kind: 'live' };
  if (month.state === 'NOT_CLOSED') return { kind: 'notClosed' };
  return { kind: 'closed', version: month.latestVersion ?? 1 };
}

/** The month shown by default: the current (live) month, else the newest one. */
export function defaultMonth(months: readonly MonthStatus[]): string | null {
  return (months.find((m) => m.state === 'LIVE') ?? months[0])?.month ?? null;
}

export function notClosedCount(months: readonly MonthStatus[]): number {
  return months.filter((m) => m.state === 'NOT_CLOSED').length;
}
