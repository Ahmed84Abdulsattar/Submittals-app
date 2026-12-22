/** The English month names every export writes (English only, ADR-0004). */
export const MONTH_NAMES = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
] as const;

/** "January" of 1 … "December" of 12; empty outside 1..12. */
export const monthNameOf = (month: number): string => MONTH_NAMES[month - 1] ?? '';

/** "Jan 2026" of "2026-01". */
export function shortMonthText(month: string): string {
  const [year, at = 0] = month.split('-').map(Number);
  return `${monthNameOf(at).slice(0, 3)} ${year}`;
}
