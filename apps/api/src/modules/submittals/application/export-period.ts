import type { ExportPeriod } from '@innovo/contracts';
import { endOfMonth } from '@innovo/domain';
import { isoDateIn } from '../../../platform/clock';

/**
 * The days of an export period (ADR-0031): whole months from the first day of `fromMonth` to the last day of `toMonth`,
 * then applied as the register's `from` / `to` (Date Submitted, or Planned Submission Date for NS rows). No months: the
 * whole project (no range). The contract already refused one month alone and a range backwards.
 */
export function periodDays({ fromMonth, toMonth }: ExportPeriod): { from?: string; to?: string } {
  if (fromMonth === undefined || toMonth === undefined) return {};
  return { from: `${fromMonth}-01`, to: endOfMonth(toMonth) };
}

/**
 * True when an ISO time falls in the period's months, counted in the business time zone (BUSINESS_TIME_ZONE, as every
 * business day and month of the app); always true without a period.
 */
export function inPeriod(at: string, { fromMonth, toMonth }: ExportPeriod, timeZone: string): boolean {
  if (fromMonth === undefined || toMonth === undefined) return true;
  const month = isoDateIn(new Date(at), timeZone).slice(0, 7);
  return month >= fromMonth && month <= toMonth;
}
