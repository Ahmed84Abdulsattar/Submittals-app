import type { LogType, MonthFigure } from '@innovo/contracts';
import { LOG_TYPE_NAMES, isRateFigure, monthFigureChangeOf } from '@innovo/domain';
import { monthNameOf } from '../../../../platform/month-text';

const numbersOf = (iso: string): number[] => iso.slice(0, 10).split('-').map(Number);
const nameOf = monthNameOf;

/** The domain's name of a log, the same on every screen and export. */
export const LOG_NAMES: Readonly<Record<LogType, string>> = LOG_TYPE_NAMES;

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

export function figureText(figure: MonthFigure, side: 'before' | 'now'): string {
  const value = figure[side];
  if (isRateFigure(figure)) return percentText(value);
  return value === null ? '–' : countText(value);
}

/** "+12", "–3", "No change"; the approval rate in percentage points (the rule: `monthFigureChangeOf`). */
export function changeText(figure: MonthFigure): string {
  const change = monthFigureChangeOf(figure);
  if (change === null) return '–';
  if (change.value === 0) return 'No change';
  const size = change.unit === 'pts' ? `${Math.abs(change.value).toFixed(1)} pts` : countText(Math.abs(change.value));
  return `${change.value > 0 ? '+' : '–'}${size}`;
}
