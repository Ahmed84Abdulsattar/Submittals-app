import type { ExportPeriod } from '@innovo/contracts';
import { monthOf, monthsEnding, type IsoMonth } from '@innovo/domain';

/** The period chosen in the export dialog (product owner, 18 Dec 2026, ADR-0031): the whole project, or whole months From–To (one month: From = To). */
export interface MonthsChoice {
  kind: 'months';
  from: IsoMonth;
  to: IsoMonth;
}
export type PeriodChoice = { kind: 'whole' } | MonthsChoice;

export const WHOLE_PROJECT: PeriodChoice = { kind: 'whole' };

/** How far back the month pickers go when the project's first month is not known. */
export const EXPORT_MONTHS_BACK = 36;

/** The month of the business day `today` (YYYY-MM-DD, from `useToday`: the server's business time zone, not UTC). */
export const currentMonth = (today: string): IsoMonth => monthOf(today);

/**
 * The months the pickers offer, newest first: from the project's first month (when known and not in the future) up to
 * the current month, else the last 36 months.
 */
export function exportMonths(today: string, first?: IsoMonth | null): IsoMonth[] {
  const last = currentMonth(today);
  const count = first && first <= last ? monthsFrom(first, last) : EXPORT_MONTHS_BACK;
  return monthsEnding(last, count).reverse();
}

function monthsFrom(first: IsoMonth, last: IsoMonth): number {
  const [fy, fm] = first.split('-').map(Number);
  const [ly, lm] = last.split('-').map(Number);
  return ((ly ?? 0) - (fy ?? 0)) * 12 + ((lm ?? 0) - (fm ?? 0)) + 1;
}

/** A new From; To follows when it would otherwise be before From. */
export function withFrom(period: MonthsChoice, from: IsoMonth): MonthsChoice {
  return { kind: 'months', from, to: period.to < from ? from : period.to };
}

/** A new To; never before From (the To list only offers From and later). */
export function withTo(period: MonthsChoice, to: IsoMonth): MonthsChoice {
  return { kind: 'months', from: period.from, to: to < period.from ? period.from : to };
}

/** The months From can be followed by: From itself and later, newest first as in the list. */
export const monthsFromOn = (months: readonly IsoMonth[], from: IsoMonth): IsoMonth[] => months.filter((m) => m >= from);

/** The query parameters of the period (contracts ExportPeriod): none for the whole project. */
export function periodParams(period: PeriodChoice): ExportPeriod {
  return period.kind === 'whole' ? {} : { fromMonth: period.from, toMonth: period.to };
}

/** The default months period: the current month in both pickers. */
export const thisMonthPeriod = (today: string): MonthsChoice => {
  const month = currentMonth(today);
  return { kind: 'months', from: month, to: month };
};
