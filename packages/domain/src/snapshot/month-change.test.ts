import { describe, expect, it } from 'vitest';
import type { KpiTiles } from '../kpi/types';
import {
  isRateFigure,
  monthChange,
  monthFigureChangeOf,
  previousClosedMonth,
  type MonthFigure,
  type MonthFigureId,
} from './month-change';

const tiles = (total: number, approved: number, rate: number | null, overdue = 0): KpiTiles => ({
  total,
  approved: { count: approved, rate },
  underReview: { count: 3, rate: 0.1 },
  reviseOrRejected: { count: 2, rate: 0.1 },
  overdue: { count: overdue, rate: 0.1 },
  lateVsPlan: { count: 0, rate: null },
});

describe('monthChange', () => {
  it('subtracts every count and the approval rate', () => {
    const figures = monthChange(tiles(20, 5, 0.25, 4), tiles(40, 20, 0.5, 1));
    const of = (id: string) => figures.find((f) => f.id === id);
    expect(of('TOTAL')).toEqual({ id: 'TOTAL', before: 20, now: 40, change: 20 });
    expect(of('OVERDUE')?.change).toBe(-3);
    expect(of('UNDER_REVIEW')?.change).toBe(0);
    expect(of('APPROVAL_RATE')?.change).toBe(0.25);
  });

  it('has no rate change when one month had nothing to rate', () => {
    const rate = monthChange(tiles(0, 0, null), tiles(4, 1, 0.25)).find((f) => f.id === 'APPROVAL_RATE');
    expect(rate).toEqual({ id: 'APPROVAL_RATE', before: null, now: 0.25, change: null });
  });
});

describe('monthFigureChangeOf', () => {
  const figure = (id: MonthFigureId, change: number | null): MonthFigure => ({ id, before: 0, now: 0, change });

  it('keeps a count as it is', () => {
    expect(monthFigureChangeOf(figure('OVERDUE', -3))).toEqual({ value: -3, unit: 'count' });
  });

  it('gives the approval rate in percentage points, one decimal', () => {
    expect(monthFigureChangeOf(figure('APPROVAL_RATE', 0.0153))).toEqual({ value: 1.5, unit: 'pts' });
    expect(monthFigureChangeOf(figure('APPROVAL_RATE', -0.25))).toEqual({ value: -25, unit: 'pts' });
  });

  it('reads a rate change too small to show as no change, and an unknown side as null', () => {
    expect(monthFigureChangeOf(figure('APPROVAL_RATE', 0.0004))).toEqual({ value: 0, unit: 'pts' });
    expect(monthFigureChangeOf(figure('TOTAL', null))).toBeNull();
  });

  it('knows which figure is a rate', () => {
    expect(isRateFigure({ id: 'APPROVAL_RATE' })).toBe(true);
    expect(isRateFigure({ id: 'APPROVED' })).toBe(false);
  });
});

describe('previousClosedMonth', () => {
  it('is the newest closed month before this one, also over a gap', () => {
    expect(previousClosedMonth(['2026-06', '2026-08', '2026-10', '2026-07'], '2026-10')).toBe('2026-08');
    expect(previousClosedMonth(['2026-10', '2026-11'], '2026-10')).toBeNull();
  });
});
