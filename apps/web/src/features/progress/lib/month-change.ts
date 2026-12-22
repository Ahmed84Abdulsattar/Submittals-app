import type { MonthFigure } from '@innovo/contracts';
import { isRateFigure, monthFigureChangeOf } from '@innovo/domain';
import { NO_RATE, formatCount, formatRate } from '@innovo/ui';

export function formatFigure(figure: MonthFigure, side: 'before' | 'now'): string {
  const value = figure[side];
  if (isRateFigure(figure)) return formatRate(value);
  return value === null ? NO_RATE : formatCount(value);
}

/**
 * "+12", "−3", "No change"; the approval rate in percentage points: "+1.5 pts". Null when one side is unknown. What a
 * change is (points, rounding) is the domain's `monthFigureChangeOf`; this only writes it.
 */
export function formatChange(figure: MonthFigure, none: string): string | null {
  const change = monthFigureChangeOf(figure);
  if (change === null) return null;
  if (change.value === 0) return none;
  const size = change.unit === 'pts' ? `${Math.abs(change.value).toFixed(1)} pts` : formatCount(Math.abs(change.value));
  return `${change.value > 0 ? '+' : '−'}${size}`;
}
