/**
 * The order of text in the register (ADR-0029, risk R1 decided 18 Dec 2026). The order has to be the same in PostgreSQL
 * and in the application, on every server: `localeCompare` and a database collation both follow the ICU version they
 * were built with, and two versions do not agree. So the rule lives here: a text gets a SORT KEY, and keys are compared
 * by code point, which every system does alike (`COLLATE "C"` over UTF-8 in SQL, `compareSortKeys` in code).
 *
 * A key has up to four parts, separated by U+0001, compared one after the other as a collation does:
 *   1. the letters and digits: lower-case, accents removed; spaces and punctuation before digits, digits before letters,
 *      the ASCII punctuation marks in the order ICU gives them;
 *   2. the accents: without one before with one;
 *   3. the case: lower before upper ("r-1" before "R-1");
 *   4. the text itself, only when it is not plain ASCII, so two different texts never share a key.
 * For ASCII text this is exactly the order of `localeCompare(other, 'en')`. Numbers are not read as numbers ("R-10" is
 * before "R-2"), as before.
 */

/** Space and the ASCII punctuation marks in ICU's order; each becomes a code point below "0", in this order. */
const BEFORE_DIGITS = ' _-,;:!?.\'"()[]{}@*/\\&#%`^+<=>|~$';
/** From U+0002: U+0001 is the separator of the parts and has to be below every character of a part. */
const RANK = new Map([...BEFORE_DIGITS].map((mark, i) => [mark, String.fromCharCode(i + 2)] as const));
const SEPARATOR = '\u0001';

/** Typographic quotes and dashes are the plain ones for sorting. */
const FOLDS: readonly (readonly [RegExp, string])[] = [
  [/[\u2018\u2019\u201A\u201B]/g, "'"],
  [/[\u201C\u201D\u201E\u201F]/g, '"'],
  [/[\u2010-\u2015\u2212]/g, '-'],
];

const LONE_SURROGATE = /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/g;
/** Control characters (tab, line break, NUL, which PostgreSQL cannot store) count as a space. */
// eslint-disable-next-line no-control-regex -- ADR-0029 R1: the key must not hold control characters
const CONTROL = /[\u0000-\u001F\u007F]/g;

const MARKS = /\p{M}/gu;
const withoutMarks = (text: string): string => text.normalize('NFKD').replace(MARKS, '');

/** Part 1. Lower-cased twice: a few capitals (İ) only give up their accent once they are lower-case. */
function lettersOf(base: string): string {
  let key = withoutMarks(base.toLowerCase());
  for (const [marks, plain] of FOLDS) key = key.replace(marks, plain);
  return key.replace(/[ -/:-@[-`{-~]/g, (mark) => RANK.get(mark) ?? mark);
}

/** One sign per character, 0 for the usual kind and 1 for the other; the zeros at the end are left out (nothing sorts below them). */
function signsOf(characters: readonly string[], isHigh: (character: string) => boolean): string {
  return characters.map((c) => (isHigh(c) ? '1' : '0')).join('').replace(/0+$/, '');
}

/** Part 2: which characters carry an accent (anything NFKD splits off as a mark). */
const accentsOf = (clean: string): string => signsOf([...clean.normalize('NFC')], (c) => c.normalize('NFKD') !== withoutMarks(c));

/** Part 3: which characters are capitals. */
const capitalsOf = (base: string): string => signsOf([...base], (c) => c !== c.toLowerCase());

/**
 * The sort key of a text; null for null and for the empty text (empty values go last). Two different texts never have
 * the same key. Never contains U+0000 or half a surrogate pair, so it can be stored as it is.
 */
export function sortKeyOf(text: string | null): string | null {
  if (text === null || text === '') return null;
  const clean = text.replace(LONE_SURROGATE, '\uFFFD').replace(CONTROL, ' ');
  const base = withoutMarks(clean);
  const parts = [lettersOf(base), accentsOf(clean), capitalsOf(base)];
  // Plain ASCII is told apart by the first three parts already.
  if (!/^[ -~]*$/.test(clean)) parts.push(clean);
  return parts.join(SEPARATOR);
}

/**
 * Compares two sort keys (or any two texts) by code point: negative, zero or positive. Not `<`: JavaScript compares
 * UTF-16 units, which puts characters beyond U+FFFF before U+E000..U+FFFF, and PostgreSQL does not.
 */
export function compareSortKeys(a: string, b: string): number {
  const [x, y] = [[...a], [...b]];
  const shared = Math.min(x.length, y.length);
  for (let i = 0; i < shared; i += 1) {
    const difference = (x[i]?.codePointAt(0) ?? 0) - (y[i]?.codePointAt(0) ?? 0);
    if (difference !== 0) return difference;
  }
  return x.length - y.length;
}
