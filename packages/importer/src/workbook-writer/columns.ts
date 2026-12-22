import type { Alignment } from 'exceljs';
import type { CellValue, ColumnKind, ColumnSpec, PlainValue, SheetSpec, TypedCell } from './spec';
import { calendarDay, instantOf, wallClock } from './zone';

const DATE = /^(\d{4})-(\d{2})-(\d{2})$/;
const DATE_TIME = /^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})(?::(\d{2}))?$/;

/** The app's one date style (packages/ui format.ts): "19 Oct 2026", "19 Oct 2026 · 09:00". */
const FORMAT: Partial<Record<ColumnKind, string>> = {
  date: 'd mmm yyyy',
  dateTime: 'd mmm yyyy "·" hh:mm',
  int: '0',
  decimal: '0.0#',
  percent: '0.0%',
};

/** Text a spreadsheet would read as a formula once a copy of the export is saved as CSV and opened again. */
const FORMULA_TRIGGER = /^[=+\-@\t\r]/;

/** Such text with a leading apostrophe: the apostrophe is part of the value, so it stays text in a CSV copy too. */
export const quotedFormulaText = (text: string): string => (FORMULA_TRIGGER.test(text) ? `'${text}` : text);

const NUMERIC: ReadonlySet<ColumnKind> = new Set(['int', 'decimal', 'percent']);
const CENTRED: ReadonlySet<ColumnKind> = new Set(['code', 'status', 'flag']);

export const MIN_WIDTH = 8;
export const MAX_WIDTH = 50;

/** The column specs of a sheet, one per header cell ('text' where none is given). */
export const columnsOf = (spec: SheetSpec): ColumnSpec[] => spec.header.map((_, i) => spec.columns?.[i] ?? { kind: 'text' });

const isTyped = (value: CellValue): value is TypedCell => typeof value === 'object' && value !== null && !(value instanceof Date);

/** The plain value of a cell and the column spec it is written with (a typed cell overrides its column). */
export function resolveCell(value: CellValue, column: ColumnSpec): { readonly value: PlainValue; readonly column: ColumnSpec } {
  return isTyped(value) ? { value: value.value, column: { kind: value.kind, format: value.format ?? column.format } } : { value, column };
}

/** Wall-clock text ('YYYY-MM-DD' or 'YYYY-MM-DD HH:mm[:ss]') as a Date of those UTC digits; null when not a real one. */
export function excelDateOf(text: string, kind: 'date' | 'dateTime'): Date | null {
  const match = (kind === 'date' ? DATE : DATE_TIME).exec(text);
  if (match === null) return null;
  const [y = 0, mo = 1, d = 1, h = 0, mi = 0, s = 0] = match.slice(1).map((part) => Number(part ?? 0));
  const date = new Date(Date.UTC(y, mo - 1, d, h, mi, s));
  const real = date.getUTCFullYear() === y && date.getUTCMonth() === mo - 1 && date.getUTCDate() === d;
  return real && h < 24 && mi < 60 && s < 60 ? date : null;
}

/** A date / date-time value as the Date exceljs writes (its UTC parts are the digits Excel shows); null when not one. */
function dateCell(value: string | Date, kind: 'date' | 'dateTime', timeZone: string): Date | null {
  if (value instanceof Date) {
    if (Number.isNaN(value.getTime())) return null;
    return kind === 'date' ? calendarDay(value) : wallClock(value, timeZone);
  }
  const instant = kind === 'dateTime' ? instantOf(value) : null;
  return instant === null ? excelDateOf(value, kind) : wallClock(instant, timeZone);
}

const decimalsOf = (format: string): number => /\.(0+)\s*%/.exec(format)?.[1]?.length ?? 0;
const rounders = new Map<number, Intl.NumberFormat>();

/** The app's rounding of a rate (packages/ui formatPercent: en-GB, half away from zero) at the format's decimals. */
export function roundedRate(fraction: number, format: string): number {
  const decimals = decimalsOf(format);
  let rounder = rounders.get(decimals);
  if (rounder === undefined) {
    rounder = new Intl.NumberFormat('en-GB', { minimumFractionDigits: decimals, maximumFractionDigits: decimals, useGrouping: false });
    rounders.set(decimals, rounder);
  }
  // Shifting the decimal point in the text gives the double nearest to the shown figure (12.3 / 100 would not).
  return Number(`${rounder.format(fraction * 100)}e-2`);
}

export interface WrittenCell {
  readonly value: string | number | Date | null;
  readonly numFmt: string | undefined;
}

/**
 * What a cell holds in the workbook. A string is always written as a string (never a formula, whatever it starts with);
 * with `quoteFormulaText`, text that starts like a formula also gets a leading apostrophe (see quotedFormulaText).
 */
export function writtenCellOf(value: PlainValue, column: ColumnSpec, timeZone: string, quoteFormulaText = false): WrittenCell {
  const format = column.format ?? FORMAT[column.kind];
  if ((column.kind === 'date' || column.kind === 'dateTime') && value !== null && typeof value !== 'number') {
    const date = dateCell(value, column.kind, timeZone);
    if (date !== null) return { value: date, numFmt: format };
  }
  if (typeof value === 'number' && Number.isFinite(value)) {
    if (column.kind === 'percent') return { value: roundedRate(value, format ?? '0.0%'), numFmt: format };
    return { value, numFmt: NUMERIC.has(column.kind) ? format : undefined };
  }
  if (value instanceof Date) return { value: Number.isNaN(value.getTime()) ? null : value.toISOString(), numFmt: undefined };
  if (typeof value === 'string') return { value: quoteFormulaText ? quotedFormulaText(value) : value, numFmt: undefined };
  return { value: typeof value === 'number' ? null : value, numFmt: undefined };
}

export function alignmentOf(kind: ColumnKind): Partial<Alignment> {
  if (kind === 'longText') return { vertical: 'top', horizontal: 'left', wrapText: true };
  if (NUMERIC.has(kind)) return { vertical: 'top', horizontal: 'right' };
  if (CENTRED.has(kind)) return { vertical: 'top', horizontal: 'center' };
  return { vertical: 'top', horizontal: kind === 'date' || kind === 'dateTime' ? 'right' : 'left' };
}

/** Characters a date takes on screen: "19 Oct 2026" / "19 Oct 2026 · 09:00". */
export const shownDateLength = (kind: 'date' | 'dateTime'): number => (kind === 'date' ? 11 : 19);

/** Characters a value takes on screen in its column. */
function shownLength(cell: CellValue, spec: ColumnSpec): number {
  const { value, column } = resolveCell(cell, spec);
  if (value === null) return 0;
  const dated = column.kind === 'date' || column.kind === 'dateTime';
  if (dated && (value instanceof Date || dateCell(String(value), column.kind, 'UTC') !== null)) return shownDateLength(column.kind);
  if (typeof value === 'string') return Math.max(...value.split('\n').map((line) => line.length));
  return column.kind === 'percent' ? 7 : String(value instanceof Date ? value.toISOString() : value).length;
}

/** Column width in characters: the given one, else the longest value or header word plus padding, 8 to 50. */
export function widthOf(spec: SheetSpec, index: number, column: ColumnSpec): number {
  if (column.width !== undefined) return column.width;
  if (column.kind === 'longText') return MAX_WIDTH;
  const header = spec.header[index] ?? '';
  const headerWord = Math.max(0, ...header.split(/\s+/).map((word) => word.length));
  let content = 0;
  for (const row of spec.rows) content = Math.max(content, shownLength(row[index] ?? null, column));
  return Math.min(MAX_WIDTH, Math.max(MIN_WIDTH, Math.max(headerWord, content) + 2));
}

/** Lines a wrapped text takes in a column `width` characters wide (an estimate: Excel does not measure on write). */
export const linesIn = (text: string, width: number): number =>
  text.split('\n').reduce((sum, line) => sum + Math.max(1, Math.ceil(line.length / Math.max(1, width - 2))), 0);
