import { describe, expect, it } from 'vitest';
import { OVERDUE_AGES, isOverdueWithin } from './overdue-age';

const row = (overdueDays: number, withConsultant = true) => ({ overdueDays, withConsultant });

describe('overdue ages', () => {
  it('puts every overdue row in exactly one age', () => {
    for (const days of [1, 7, 8, 14, 15, 30, 31, 400]) {
      expect(OVERDUE_AGES.filter((age) => isOverdueWithin(row(days), age))).toHaveLength(1);
      expect(isOverdueWithin(row(days))).toBe(true);
    }
  });

  it('leaves out rows that are not overdue, and a value left on a returned row', () => {
    expect(isOverdueWithin(row(0))).toBe(false);
    expect(isOverdueWithin(row(12, false))).toBe(false);
    expect(OVERDUE_AGES.some((age) => isOverdueWithin(row(12, false), age))).toBe(false);
  });
});
