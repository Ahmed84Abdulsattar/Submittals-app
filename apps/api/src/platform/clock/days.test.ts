import { describe, expect, it } from 'vitest';
import { dateColumnOf, dayOfDateColumn } from './days';

describe('date columns and calendar days', () => {
  it('a day is midnight UTC in a date column, and back', () => {
    expect(dateColumnOf('2026-12-18')).toEqual(new Date('2026-12-18T00:00:00.000Z'));
    expect(dayOfDateColumn(new Date('2026-12-18T00:00:00.000Z'))).toBe('2026-12-18');
    expect(dayOfDateColumn(dateColumnOf('2026-02-28'))).toBe('2026-02-28');
  });

  it('a null stays null (the nullable columns of issues and submittal rows)', () => {
    expect(dateColumnOf(null)).toBeNull();
    expect(dayOfDateColumn(null)).toBeNull();
  });
});
