import { describe, expect, it } from 'vitest';
import { seeded } from '../__tests__/portfolio.generator';
import { compareSortKeys, sortKeyOf } from './sort-key';

const order = (texts: readonly string[]): string[] =>
  [...texts].sort((a, b) => compareSortKeys(sortKeyOf(a) ?? '', sortKeyOf(b) ?? ''));
const same = (a: string, b: string): boolean => sortKeyOf(a) === sortKeyOf(b);

describe('sortKeyOf (ADR-0029 R1)', () => {
  it('has no key for nothing: null and the empty text go last', () => {
    expect(sortKeyOf(null)).toBeNull();
    expect(sortKeyOf('')).toBeNull();
    expect(sortKeyOf(' ')).not.toBeNull();
  });

  it('sorts by letters first, then accents (without before with), then case (lower before upper)', () => {
    expect(order(['R-1', 'r-2', 'r-1', 'R-2'])).toEqual(['r-1', 'R-1', 'r-2', 'R-2']);
    expect(order(['Façade', 'facade', 'Facade', 'façade', 'facadf'])).toEqual(['facade', 'Facade', 'façade', 'Façade', 'facadf']);
    expect(order(['aB', 'Ab', 'ab', 'AB'])).toEqual(['ab', 'aB', 'Ab', 'AB']);
    expect(order(['İstanbul', 'istanbul', 'isu'])).toEqual(['istanbul', 'İstanbul', 'isu']);
  });

  it('keeps typographic quotes and dashes next to the plain ones, and never gives two texts one key', () => {
    expect(order(['O’Briem', "O'Brien", 'O’Brien', "O'Briem"])).toEqual(["O'Briem", 'O’Briem', "O'Brien", 'O’Brien']);
    expect(order(['SD–002', 'SD-001', 'SD–001'])).toEqual(['SD-001', 'SD–001', 'SD–002']);
    for (const [a, b] of [['O’Brien', "O'Brien"], ['é', 'è'], ['ﬁ', 'fi'], ['a', 'A'], ['a ', 'a']] as const) expect(same(a, b)).toBe(false);
  });

  it('puts spaces and punctuation before digits, digits before letters', () => {
    expect(order(['A1', 'AA', 'A_1', 'A-1', 'A 1', 'A.1', 'A/1', 'A'])).toEqual(['A', 'A 1', 'A_1', 'A-1', 'A.1', 'A/1', 'A1', 'AA']);
    expect(order(['R-10', 'R-2', 'R-1'])).toEqual(['R-1', 'R-10', 'R-2']);
  });

  it('orders ASCII text exactly as localeCompare("en") does, case included', () => {
    const random = seeded(7);
    // Half of the pairs are one text in two spellings of case, so the case part decides often.
    const letters = 'abAB-_ 12';
    const any = (): string => String.fromCharCode(32 + Math.floor(random() * 95));
    const few = (): string => letters.charAt(Math.floor(random() * letters.length));
    const text = (): string => Array.from({ length: 1 + Math.floor(random() * 6) }, i % 2 === 0 ? any : few).join('');
    let i = 0;
    for (i = 0; i < 20_000; i += 1) {
      const [a, b] = [text(), text()];
      const expected = Math.sign(a.localeCompare(b, 'en'));
      expect([a, b, Math.sign(compareSortKeys(sortKeyOf(a) ?? '', sortKeyOf(b) ?? ''))]).toEqual([a, b, expected]);
    }
  });

  it('can be stored: no control character, no half surrogate pair', () => {
    const key = sortKeyOf('a\u0000b\tc\nd\uD83De') ?? '';
    expect(key).toBe(sortKeyOf('a b c d\uFFFDe'));
    expect(/[\uD800-\uDFFF]/.test(key)).toBe(false);
    expect(Buffer.from(key, 'utf8').toString('utf8')).toBe(key);
  });
});

describe('compareSortKeys', () => {
  it('compares by code point, as COLLATE "C" does over UTF-8', () => {
    // U+1F600 is after U+FF5E by code point, before it by UTF-16 unit.
    expect(compareSortKeys('\u{1F600}', '\uFF5E')).toBeGreaterThan(0);
    expect('\u{1F600}' < '\uFF5E').toBe(true);
    expect(compareSortKeys('ab', 'abc')).toBeLessThan(0);
    expect(compareSortKeys('abc', 'abc')).toBe(0);
  });

  it('agrees with the byte order of UTF-8', () => {
    const random = seeded(11);
    const points = [0x41, 0x7a, 0xe9, 0x633, 0x20ac, 0xd7ff, 0xe000, 0xff5e, 0x1f600, 0x10000];
    const text = (): string => Array.from({ length: Math.floor(random() * 4) }, () => String.fromCodePoint(points[Math.floor(random() * points.length)] ?? 0x41)).join('');
    for (let i = 0; i < 5_000; i += 1) {
      const [a, b] = [text(), text()];
      expect(Math.sign(compareSortKeys(a, b))).toBe(Math.sign(Buffer.compare(Buffer.from(a, 'utf8'), Buffer.from(b, 'utf8'))));
    }
  });
});
