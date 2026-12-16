import type { LogType, MonthFigure } from '@innovo/contracts';

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'] as const;
const numbersOf = (iso: string): number[] => iso.slice(0, 10).split('-').map(Number);
const nameOf = (month: number): string => MONTHS[month - 1] ?? '';

export const LOG_NAMES: Readonly<Record<LogType, string>> = { SD: 'Shop Drawings', MS: 'Materials', AB: 'As Built' };

/** "31 Oct 2026" */
export function dateText(iso: string): string {
  const [year, month = 0, day] = numbersOf(iso);
  return `${day} ${nameOf(month).slice(0, 3)} ${year}`;
}

/** "October 2026" */
export function monthText(month: string): string {
  const [year, at = 0] = numbersOf(month);
  return `${nameOf(at)} ${year}`;
}

/** "Oct 26" */
export function shortMonth(month: string): string {
  const [year = 0, at = 0] = numbersOf(month);
  return `${nameOf(at).slice(0, 3)} ${String(year).slice(2)}`;
}

export const countText = (count: number): string => count.toLocaleString('en-GB');
/** "93.5%", or a dash when there is nothing to rate. */
export const percentText = (rate: number | null): string => (rate === null ? '–' : `${(rate * 100).toFixed(1)}%`);

const isRate = (figure: MonthFigure) => figure.id === 'APPROVAL_RATE';

export function figureText(figure: MonthFigure, side: 'before' | 'now'): string {
  const value = figure[side];
  if (isRate(figure)) return percentText(value);
  return value === null ? '–' : countText(value);
}

/** "+12", "–3", "No change"; the approval rate in percentage points. */
export function changeText(figure: MonthFigure): string {
  if (figure.change === null) return '–';
  const value = isRate(figure) ? Math.round(figure.change * 1000) / 10 : figure.change;
  if (value === 0) return 'No change';
  const size = isRate(figure) ? `${Math.abs(value).toFixed(1)} pts` : countText(Math.abs(value));
  return `${value > 0 ? '+' : '–'}${size}`;
}
