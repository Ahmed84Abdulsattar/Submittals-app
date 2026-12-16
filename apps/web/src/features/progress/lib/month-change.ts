import type { MonthFigure } from '@innovo/contracts';
import { NO_RATE, formatCount, formatRate } from '@innovo/ui';

const isRate = (figure: MonthFigure) => figure.id === 'APPROVAL_RATE';

export function formatFigure(figure: MonthFigure, side: 'before' | 'now'): string {
  const value = figure[side];
  if (isRate(figure)) return formatRate(value);
  return value === null ? NO_RATE : formatCount(value);
}

/** "+12", "−3", "No change"; the approval rate in percentage points: "+1.5 pts". Null when one side is unknown. */
export function formatChange(figure: MonthFigure, none: string): string | null {
  if (figure.change === null) return null;
  const value = isRate(figure) ? Math.round(figure.change * 1000) / 10 : figure.change;
  if (value === 0) return none;
  const size = isRate(figure) ? `${Math.abs(value).toFixed(1)} pts` : formatCount(Math.abs(value));
  return `${value > 0 ? '+' : '−'}${size}`;
}
