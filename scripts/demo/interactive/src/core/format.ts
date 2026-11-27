/** Formatting only (CONTRIBUTING.md 4.6: the UI never computes a rate, it only shows what @innovo/domain returns). */
import type { LogType, Rate, Status } from '@innovo/domain';

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const MONTHS_LONG = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];

/** 0.4193 -> "41.9%"; null (zero base) -> "–". */
export function pct(rate: Rate, digits = 1): string {
  return rate === null ? '–' : `${(rate * 100).toFixed(digits)}%`;
}

/** The number part of a percentage ("41.9") for the big KPI figures. */
export function pctNumber(rate: Rate, digits = 1): string {
  return rate === null ? '–' : (rate * 100).toFixed(digits);
}

export const count = (n: number): string => n.toLocaleString('en-GB');

/** "2026-10-19" -> "19 Oct 2026"; null -> "–". */
export function date(iso: string | null | undefined): string {
  if (!iso) return '–';
  const [y, m, d] = iso.slice(0, 10).split('-').map(Number);
  if (!y || !m || !d) return iso;
  return `${d} ${MONTHS[m - 1]} ${y}`;
}

/** "2026-10-19T09:00:00Z" -> "19 Oct 2026, 09:00" (UTC, as the app shows times). */
export function dateTime(iso: string | null | undefined): string {
  if (!iso) return '–';
  return `${date(iso)}, ${iso.slice(11, 16)}`;
}

/** "2026-10" -> "Oct 26". */
export function monthShort(month: string): string {
  const [y, m] = month.split('-').map(Number);
  return `${MONTHS[(m ?? 1) - 1]} ${String(y).slice(2)}`;
}

/** "2026-10" -> "October 2026". */
export function monthLong(month: string): string {
  const [y, m] = month.split('-').map(Number);
  return `${MONTHS_LONG[(m ?? 1) - 1]} ${y}`;
}

export const LOG_LABELS: Readonly<Record<LogType, string>> = {
  SD: 'Shop Drawings',
  MS: 'Materials',
  AB: 'As Built',
};

/** Status letters in the app's order, with the plain-language meaning (docs/05 §4). */
export const STATUS_META: Readonly<Record<Status, { readonly label: string; readonly cls: string }>> = {
  A: { label: 'Approved', cls: 'a' },
  B: { label: 'Approved as noted', cls: 'b' },
  C: { label: 'Revise and resubmit', cls: 'c' },
  D: { label: 'Rejected', cls: 'd' },
  E: { label: 'For information', cls: 'e' },
  TR: { label: 'Terminated', cls: 'tr' },
  UR: { label: 'Under review', cls: 'ur' },
  NS: { label: 'Not submitted', cls: 'ns' },
};

export const STATUS_ORDER: readonly Status[] = ['A', 'B', 'C', 'D', 'E', 'TR', 'UR', 'NS'];

export const plural = (n: number, one: string, many = `${one}s`): string =>
  `${count(n)} ${n === 1 ? one : many}`;
