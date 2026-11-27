import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { UNIFIED_V1_DISCIPLINES } from '../seed/unified-v1';
import { disciplineSetProblems, fallbackDiscipline, resolveDiscipline } from './discipline';

const set = UNIFIED_V1_DISCIPLINES;

describe('resolveDiscipline (D48, ADR-0017)', () => {
  it.each([
    ['GEN', 'GEN'],
    ['STU', 'STU'],
    ['STR', 'STU'],
    ['st', 'STU'],
    ['CIVIL', 'CIVIL'],
    ['civ', 'CIVIL'],
    ['AR', 'ARC'],
    ['ID', 'INT'],
    ['int', 'INT'],
    ['VT', 'VET'],
    [' vtr ', 'VET'],
    ['LA', 'LAN'],
    ['ls', 'LAN'],
    ['FAC', 'BMU'],
    ['bmu', 'BMU'],
    ['ot', 'OT'],
  ])('maps %s to %s, case-insensitively after trim', (value, code) => {
    expect(resolveDiscipline(value, set)).toEqual({ code, match: 'EXACT' });
  });

  it('counts an unknown code as the fallback OT, flagged UNKNOWN', () => {
    expect(resolveDiscipline('POOL', set)).toEqual({ code: 'OT', match: 'UNKNOWN' });
    expect(resolveDiscipline('S T', set)).toEqual({ code: 'OT', match: 'UNKNOWN' });
  });

  it('counts a blank value as the fallback OT, flagged BLANK', () => {
    expect(resolveDiscipline(null, set)).toEqual({ code: 'OT', match: 'BLANK' });
    expect(resolveDiscipline('  ', set)).toEqual({ code: 'OT', match: 'BLANK' });
  });

  it('reads the variants and the fallback from the data, not from constants', () => {
    const custom = [
      { code: 'X1', name: 'One', variants: ['ALPHA'] },
      { code: 'Z9', name: 'Rest', fallback: true },
    ];
    expect(resolveDiscipline('alpha', custom).code).toBe('X1');
    expect(resolveDiscipline('STR', custom)).toEqual({ code: 'Z9', match: 'UNKNOWN' });
  });

  it('gives "?" when the set has no fallback', () => {
    expect(fallbackDiscipline([{ code: 'A', name: 'A' }])).toBe('?');
    expect(resolveDiscipline('B', [{ code: 'A', name: 'A' }]).code).toBe('?');
  });
});

describe('disciplineSetProblems', () => {
  it('accepts the unified v1 set', () => {
    expect(disciplineSetProblems(set)).toEqual([]);
  });

  it('reports a code claimed by two disciplines and more than one fallback', () => {
    const bad = [
      { code: 'STU', name: 'Structural', variants: ['STR'], fallback: true },
      { code: 'STR', name: 'Steel', fallback: true },
    ];
    expect(disciplineSetProblems(bad)).toEqual([
      { kind: 'DUPLICATE_CODE', value: 'str' },
      { kind: 'MULTIPLE_FALLBACKS', value: 'STU, STR' },
    ]);
  });
});

describe('unified v1 seed', () => {
  it('mirrors docs/data/reference/disciplines.csv (the reference data the database is seeded from)', () => {
    const csv = readFileSync(
      new URL('../../../../docs/data/reference/disciplines.csv', import.meta.url),
      'utf8',
    );
    const rows = csv
      .trim()
      .split(/\r?\n/)
      .slice(1)
      .map((line) => line.split(','));
    expect(
      rows.map(([code = '', name = '', variants = '', fallback = '']) => ({
        code,
        name,
        variants: variants === '' ? [] : variants.split(';'),
        ...(fallback === 'Y' ? { fallback: true } : {}),
      })),
    ).toEqual(set);
  });
});
