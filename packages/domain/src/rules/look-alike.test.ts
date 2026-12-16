import { describe, expect, it } from 'vitest';
import { lookAlikeSubcontractors } from './look-alike';

const times = (name: string, n: number): string[] => Array.from({ length: n }, () => name);
const pairs = (names: (string | null)[], aliases = {}) =>
  lookAlikeSubcontractors(names, Array.isArray(aliases) ? aliases : []).map((p) => `${p.name} (${p.rows}) ~ ${p.like} (${p.likeRows})`);

describe('lookAlikeSubcontractors', () => {
  it('proposes a typing slip and a missing general word, the rarer name first', () => {
    expect(pairs([...times('Al Nasr Metals', 5), 'Al Nsar Metals', ...times('Gulf Steel Trading', 2), ...times('Gulf Steel', 4), null])).toEqual([
      'Gulf Steel Trading (2) ~ Gulf Steel (4)',
      'Al Nsar Metals (1) ~ Al Nasr Metals (5)',
    ]);
  });

  it('counts spellings that are one subcontractor already as one', () => {
    expect(pairs(['ABC Doors LLC', 'ABC Doors L.L.C.', 'M/s ABC Doors'])).toEqual([]);
    const merged = [{ fromKey: 'gulfstl', toKey: 'gulfsteel', toName: 'Gulf Steel' }];
    expect(pairs(['Gulf Stl', 'Gulf Steel'], merged)).toEqual([]);
  });

  it('keeps apart short names, other numbers and other firms', () => {
    expect(pairs(['ABC', 'ABD', 'Emirates Zone 1', 'Emirates Zone 2', 'Gulf Steel', 'Gulf Glass'])).toEqual([]);
  });
});
