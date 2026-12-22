import { MS_PER_DAY } from '@innovo/domain';
import { cellText } from '../cells';
import { isCellError, type Cell } from '../sheet-reader';

/** Result of reading one raw cell. `invalid` carries the text to show next to the warning. */
export type Parsed<T> =
  | { readonly kind: 'value'; readonly value: T }
  | { readonly kind: 'blank' }
  | { readonly kind: 'invalid'; readonly reason: string }
  | { readonly kind: 'formulaError'; readonly error: string };

const BLANK = { kind: 'blank' } as const;
const ok = <T>(value: T): Parsed<T> => ({ kind: 'value', value });
const bad = (reason: string): Parsed<never> => ({ kind: 'invalid', reason });

function errorOf(cell: Cell): Parsed<never> | null {
  return isCellError(cell) ? { kind: 'formulaError', error: cell.error } : null;
}

/** Text: NFKC, trimmed; inner whitespace collapsed unless `keepLines` (remarks, titles). Empty = blank. */
export function parseText(cell: Cell, keepLines = false): Parsed<string> {
  const failed = errorOf(cell);
  if (failed) return failed;
  const text = cellText(cell);
  if (text === null) return BLANK;
  const normal = text.normalize('NFKC');
  return ok(keepLines ? normal.trim() : normal.replace(/\s+/g, ' ').trim());
}

const EXCEL_EPOCH_MS = Date.UTC(1899, 11, 30);
const DATE_1904_OFFSET = 1462;
const MIN_DATE = '2000-01-01';
const MAX_DATE = '2100-12-31';

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];

function monthNumber(name: string): number | null {
  const index = MONTHS.indexOf(name.slice(0, 3).toLowerCase());
  return index < 0 ? null : index + 1;
}

function realDate(y: number, m: number, d: number): string | null {
  const date = new Date(Date.UTC(y, m - 1, d));
  const real = date.getUTCFullYear() === y && date.getUTCMonth() === m - 1 && date.getUTCDate() === d;
  return real ? date.toISOString().slice(0, 10) : null;
}

const NUMERIC_DATE = /^(\d{1,2})[./-](\d{1,2})[./-](\d{4})$/;
const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})(?:[T ].*)?$/;
const NAMED_DATE = /^(\d{1,2})[- ]([A-Za-z]{3,9})[- ](\d{4}|\d{2})$/;

function textDate(text: string, twoDigitYears: boolean): string | null {
  const iso = ISO_DATE.exec(text);
  if (iso) return realDate(Number(iso[1]), Number(iso[2]), Number(iso[3]));
  const numeric = NUMERIC_DATE.exec(text);
  if (numeric) return realDate(Number(numeric[3]), Number(numeric[2]), Number(numeric[1]));
  const named = NAMED_DATE.exec(text);
  if (!named) return null;
  const month = monthNumber(named[2] ?? '');
  const yearText = named[3] ?? '';
  if (month === null || (yearText.length === 2 && !twoDigitYears)) return null;
  const year = yearText.length === 2 ? 2000 + Number(yearText) : Number(yearText);
  return realDate(year, month, Number(named[1]));
}

export interface DateOptions {
  /** Workbook uses the 1904 date system. */
  readonly date1904?: boolean;
  /** Legacy logs: `31-Jul-25` means 2025. */
  readonly twoDigitYears?: boolean;
}

/**
 * Date cell (docs/data/import-mapping.md 7.2): Excel serial number, or text in the accepted formats.
 * The date must be real and between 2000-01-01 and 2100-12-31, otherwise it is invalid (a serial like 12 is rejected).
 */
export function parseDate(cell: Cell, options: DateOptions = {}): Parsed<string> {
  const failed = errorOf(cell);
  if (failed) return failed;
  let iso: string | null = null;
  let shown = '';
  if (typeof cell === 'number') {
    shown = String(cell);
    const serial = Math.floor(cell) + (options.date1904 ? DATE_1904_OFFSET : 0);
    iso = Number.isFinite(cell) ? new Date(EXCEL_EPOCH_MS + serial * MS_PER_DAY).toISOString().slice(0, 10) : null;
  } else {
    const text = cellText(cell);
    if (text === null) return BLANK;
    shown = text;
    iso = textDate(text, options.twoDigitYears === true);
  }
  if (iso === null || iso < MIN_DATE || iso > MAX_DATE) return bad(`"${shown}" is not a valid date`);
  return ok(iso);
}

/** Whole number (counts, overdue days): number cells or digit text (thousands comma and ".0" allowed). */
export function parseInteger(cell: Cell): Parsed<number> {
  const failed = errorOf(cell);
  if (failed) return failed;
  if (typeof cell === 'number') return Number.isInteger(cell) ? ok(cell) : bad(`"${cell}" is not a whole number`);
  const text = cellText(cell);
  if (text === null) return BLANK;
  const clean = text.replace(/,/g, '');
  if (!/^-?\d+(\.0+)?$/.test(clean)) return bad(`"${text}" is not a whole number`);
  return ok(Math.trunc(Number(clean)));
}

/** Rev. (docs/data/import-mapping.md 7.4): 0, "0", "00", "1.0" and 1 are numbers; text such as "A" or "R1" and negatives are invalid. */
export function parseRevision(cell: Cell): Parsed<number> {
  const failed = errorOf(cell);
  if (failed) return failed;
  if (typeof cell === 'number') return Number.isInteger(cell) && cell >= 0 ? ok(cell) : bad(`"${cell}" is not a revision number`);
  const text = cellText(cell);
  if (text === null) return BLANK;
  return /^0*\d+(\.0+)?$/.test(text) ? ok(Math.trunc(Number(text))) : bad(`"${text}" is not a revision number (0, 1, 2 ...)`);
}

export type YesNo = 'Y' | 'N' | 'N/A';

/** Y/YES, N/NO, N/A/NA; other text is invalid (the caller keeps it as text and warns VALUE_NOT_IN_LIST). */
export function parseYesNo(cell: Cell): Parsed<YesNo> {
  const failed = errorOf(cell);
  if (failed) return failed;
  const text = cellText(cell);
  if (text === null) return BLANK;
  const key = text.toUpperCase().replace(/\s+/g, '');
  if (key === 'Y' || key === 'YES') return ok('Y');
  if (key === 'N' || key === 'NO') return ok('N');
  if (key === 'N/A' || key === 'NA') return ok('N/A');
  return bad(text);
}

/** Case-insensitive key for matching Lists values and reference numbers. */
export function lookupKey(text: string): string {
  return text.normalize('NFKC').replace(/\s+/g, ' ').trim().toLowerCase();
}
