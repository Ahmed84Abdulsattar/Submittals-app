import { describe, expect, it } from 'vitest';
import {
  LEGACY_STATUS_ALIASES,
  normaliseConsultantCode,
  type StatusAliasTable,
} from './consultant-code';

const code = (raw: string | number | null, aliases?: StatusAliasTable) =>
  normaliseConsultantCode(raw, aliases).code;

describe('normaliseConsultantCode', () => {
  it.each(['A', 'B', 'C', 'D', 'E', 'TR'])(
    'keeps the standard code %s, not counted as normalised',
    (c) => {
      expect(normaliseConsultantCode(c)).toEqual({ code: c, normalised: false, warning: null });
    },
  );

  it.each([
    ['1', 'A'],
    [2, 'B'],
    ['3', 'C'],
    ['4', 'E'],
    ['Code 2', 'B'],
    ['CODE 2', 'B'],
    ['code1', 'A'],
    ['CODE-3', 'C'],
    ['Code: 4', 'E'],
    [' b ', 'B'],
    ['e', 'E'],
    ['tr', 'TR'],
    ['W', 'TR'],
  ])('maps %j to %s (normalised)', (raw, expected) => {
    expect(normaliseConsultantCode(raw)).toEqual({
      code: expected,
      normalised: true,
      warning: null,
    });
  });

  it('treats blank as no code without a warning', () => {
    expect(normaliseConsultantCode(null)).toEqual({ code: null, normalised: false, warning: null });
    expect(normaliseConsultantCode('   ')).toEqual({
      code: null,
      normalised: false,
      warning: null,
    });
  });

  it('accepts a typed UR / NS as "no code" (the status comes from the dates)', () => {
    expect(normaliseConsultantCode('UR')).toEqual({ code: null, normalised: false, warning: null });
    expect(code('ns')).toBeNull();
  });

  it('drops an unknown value with UNKNOWN_STATUS (status falls back to UR / NS, ADR-0007 C1)', () => {
    for (const raw of ['Replied by Abdallah', '5', 'Code 5', 'fyi', 'AWA']) {
      expect(normaliseConsultantCode(raw), raw).toEqual({
        code: null,
        normalised: false,
        warning: 'UNKNOWN_STATUS',
      });
    }
  });

  it('applies the legacy aliases (Q13) and TR prefixes', () => {
    expect(code('fyi', LEGACY_STATUS_ALIASES)).toBe('E');
    expect(code('For Reference', LEGACY_STATUS_ALIASES)).toBe('E');
    expect(code('Reference', LEGACY_STATUS_ALIASES)).toBe('E');
    expect(code('Reviewed', LEGACY_STATUS_ALIASES)).toBe('B');
    expect(code('closed', LEGACY_STATUS_ALIASES)).toBe('TR');
    expect(code('Revise & Resubmit', LEGACY_STATUS_ALIASES)).toBe('C');
    expect(code('Not in use - C', LEGACY_STATUS_ALIASES)).toBe('TR');
    expect(code('terminated as per Mr. Abdallah', LEGACY_STATUS_ALIASES)).toBe('TR');
    expect(normaliseConsultantCode('AWA', LEGACY_STATUS_ALIASES)).toEqual({
      code: null,
      normalised: true,
      warning: null,
    });
    expect(normaliseConsultantCode('B+R', LEGACY_STATUS_ALIASES).warning).toBe('UNKNOWN_STATUS');
  });

  it('lets a profile re-map a standard code (i125 materials: D = information -> E)', () => {
    const i125: StatusAliasTable = {
      ...LEGACY_STATUS_ALIASES,
      exact: { ...LEGACY_STATUS_ALIASES.exact, D: 'E' },
    };
    expect(code('D', i125)).toBe('E');
    expect(code('D')).toBe('D');
  });
});
