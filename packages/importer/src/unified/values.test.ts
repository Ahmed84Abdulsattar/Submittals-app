import { describe, expect, it } from 'vitest';
import { parseDate, parseInteger, parseRevision, parseText, parseYesNo } from './values';

const value = (v: unknown): unknown => (typeof v === 'object' && v !== null && 'value' in v ? (v as { value: unknown }).value : v);

describe('parseDate', () => {
  it.each([
    [46314, '2026-10-19'],
    ['2026-10-19', '2026-10-19'],
    ['2026-10-19T00:00:00', '2026-10-19'],
    ['15/09/2026', '2026-09-15'],
    ['15-09-2026', '2026-09-15'],
    ['15.09.2026', '2026-09-15'],
    ['5-Sep-2026', '2026-09-05'],
    ['5 September 2026', '2026-09-05'],
  ])('reads %j as %s', (input, iso) => {
    expect(value(parseDate(input))).toBe(iso);
  });

  it('rejects serial 12 (1900), impossible dates, two-digit years and years past 2100', () => {
    for (const bad of [12, '31/02/2026', '31-Jul-25', '01/01/2101', 'next week', 3_000_000]) {
      expect(parseDate(bad).kind).toBe('invalid');
    }
  });

  it('accepts two-digit years only when asked (legacy)', () => {
    expect(value(parseDate('31-Jul-25', { twoDigitYears: true }))).toBe('2025-07-31');
  });

  it('honours the 1904 date system', () => {
    expect(value(parseDate(46314 - 1462, { date1904: true }))).toBe('2026-10-19');
  });

  it('treats blanks as blank and formula errors as formula errors', () => {
    expect(parseDate(null).kind).toBe('blank');
    expect(parseDate({ error: '#N/A' }).kind).toBe('formulaError');
  });
});

describe('parseRevision', () => {
  it.each([[0, 0], ['0', 0], ['00', 0], ['1.0', 1], [2, 2], [' 3 ', 3]])('reads %j as %i', (input, rev) => {
    expect(value(parseRevision(input))).toBe(rev);
  });

  it('rejects text and negatives, and blank stays blank', () => {
    for (const bad of ['A', 'R1', 'Rev 2', -1, 1.5]) expect(parseRevision(bad).kind).toBe('invalid');
    expect(parseRevision('  ').kind).toBe('blank');
  });
});

describe('parseInteger / parseYesNo / parseText', () => {
  it('reads whole numbers from numbers and digit text', () => {
    expect(value(parseInteger('1,200'))).toBe(1200);
    expect(value(parseInteger('12.0'))).toBe(12);
    expect(parseInteger('n/a').kind).toBe('invalid');
    expect(parseInteger(1.5).kind).toBe('invalid');
  });

  it('normalises Y / N / N/A and flags other text', () => {
    expect(value(parseYesNo(' yes '))).toBe('Y');
    expect(value(parseYesNo('No'))).toBe('N');
    expect(value(parseYesNo('n/a'))).toBe('N/A');
    expect(parseYesNo('maybe')).toEqual({ kind: 'invalid', reason: 'maybe' });
  });

  it('collapses spaces except where lines are kept', () => {
    expect(value(parseText('  a   b  '))).toBe('a b');
    expect(value(parseText('a  b\nc', true))).toBe('a  b\nc');
  });
});
