import { describe, expect, it } from 'vitest';
import type { MonthFigure } from '@innovo/contracts';
import { formatChange, formatFigure } from './month-change';

const figure = (id: MonthFigure['id'], before: number | null, now: number | null): MonthFigure => ({
  id,
  before,
  now,
  change: before === null || now === null ? null : now - before,
});

describe('month change wording', () => {
  it('writes counts with their sign', () => {
    expect(formatChange(figure('TOTAL', 10, 1210), 'none')).toBe('+1,200');
    expect(formatChange(figure('OVERDUE', 5, 2), 'none')).toBe('−3');
    expect(formatChange(figure('OVERDUE', 5, 5), 'none')).toBe('none');
  });

  it('writes the approval rate in points, and nothing when one month had no rate', () => {
    const rate = figure('APPROVAL_RATE', 0.25, 0.4);
    expect([formatFigure(rate, 'before'), formatFigure(rate, 'now'), formatChange(rate, 'none')]).toEqual(['25.0%', '40.0%', '+15.0 pts']);
    expect(formatChange(figure('APPROVAL_RATE', 0.25, 0.2501), 'none')).toBe('none');
    expect(formatChange(figure('APPROVAL_RATE', null, 0.4), 'none')).toBeNull();
  });
});
