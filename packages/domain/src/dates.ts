import { InvalidDateError } from './errors';

/**
 * Calendar date without time or zone, `YYYY-MM-DD` (e.g. "2026-09-30").
 * Submittal dates are calendar days in the log, so the domain never uses timestamps for them.
 */
export type IsoDate = string;

/** Calendar month, `YYYY-MM` (e.g. "2026-09"). Key of a monthly snapshot. */
export type IsoMonth = string;

const DATE_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;
const MONTH_PATTERN = /^\d{4}-(0[1-9]|1[0-2])$/;
/** Milliseconds in a calendar day (UTC days, no daylight saving). */
export const MS_PER_DAY = 86_400_000;

/** Days since 1970-01-01 for a valid ISO date; throws InvalidDateError otherwise (e.g. "2026-02-30"). */
function toEpochDay(date: IsoDate): number {
  const match = DATE_PATTERN.exec(date);
  if (!match) throw new InvalidDateError(date);
  const [year, month, day] = [Number(match[1]), Number(match[2]), Number(match[3])];
  const ms = Date.UTC(year, month - 1, day);
  const check = new Date(ms);
  if (check.getUTCMonth() !== month - 1 || check.getUTCDate() !== day) {
    throw new InvalidDateError(date);
  }
  return ms / MS_PER_DAY;
}

export function isIsoDate(value: string): boolean {
  try {
    toEpochDay(value);
    return true;
  } catch {
    return false;
  }
}

export function isIsoMonth(value: string): boolean {
  return MONTH_PATTERN.test(value);
}

/** Whole calendar days from `from` to `to` (negative when `to` is earlier). */
export function daysBetween(from: IsoDate, to: IsoDate): number {
  return toEpochDay(to) - toEpochDay(from);
}

/** The month a date falls in: "2026-09-30" -> "2026-09". */
export function monthOf(date: IsoDate): IsoMonth {
  toEpochDay(date);
  return date.slice(0, 7);
}

function fromEpochDay(day: number): IsoDate {
  return new Date(day * MS_PER_DAY).toISOString().slice(0, 10);
}

/** `date` plus `days` calendar days (negative to go back). */
export function addDays(date: IsoDate, days: number): IsoDate {
  return fromEpochDay(toEpochDay(date) + days);
}

function assertMonth(month: IsoMonth): void {
  if (!isIsoMonth(month)) throw new InvalidDateError(month);
}

/** `month` plus `count` calendar months: ("2026-01", -2) -> "2025-11". */
export function addMonths(month: IsoMonth, count: number): IsoMonth {
  assertMonth(month);
  const index = Number(month.slice(0, 4)) * 12 + Number(month.slice(5, 7)) - 1 + count;
  const year = Math.floor(index / 12);
  return `${String(year).padStart(4, '0')}-${String((index % 12) + 1).padStart(2, '0')}`;
}

/** Last calendar day of a month: "2026-02" -> "2026-02-28". */
export function endOfMonth(month: IsoMonth): IsoDate {
  return addDays(`${addMonths(month, 1)}-01`, -1);
}

/** The `count` months ending in `last`, oldest first: ("2026-10", 12) -> "2025-11" … "2026-10". */
export function monthsEnding(last: IsoMonth, count: number): IsoMonth[] {
  return Array.from({ length: count }, (_, i) => addMonths(last, i - count + 1));
}
