import * as XLSX from 'xlsx';
import { assertReadable, ImportLimitError, MAX_ROWS_PER_SHEET } from './limits';
import { assertNoMacroParts } from './macros';
import { assertArchiveLimits, assertInflatedLimits } from './zip-scan';
/** Binary workbook as handed over by the browser (File.arrayBuffer()) or Node (fs.readFile). */
export type WorkbookInput = ArrayBuffer | Uint8Array;

/** A formula error cell (#DIV/0!, #NAME?, ...). Kept apart from text so it can never be read as data. */
export interface CellError {
  readonly error: string;
}

export type Cell = string | number | boolean | CellError | null;

/** Sheet as a plain grid: `rows[r][c]` is Excel row r+1, column c (0 = A). Empty cells are null. */
export interface Grid {
  readonly name: string;
  readonly rows: readonly (readonly Cell[])[];
  /** True when the sheet had more than MAX_ROWS_PER_SHEET rows and the rest was not read. */
  readonly truncated: boolean;
}

/**
 * The logs are 800-1,100 columns wide but only A..P hold data. Reading is capped
 * so a stray format on column APY costs nothing. Detailed Summary is the widest real table (AE = 31).
 */
const MAX_COLUMNS = 64;

export function isCellError(cell: Cell): cell is CellError {
  return typeof cell === 'object' && cell !== null;
}

/** Lower-case, trimmed, single-spaced: "Area of Concern " matches "area of concern". */
export function normaliseSheetName(name: string): string {
  return name.replace(/\s+/g, ' ').trim().toLowerCase();
}

export function columnLetter(index: number): string {
  return XLSX.utils.encode_col(index);
}

function readCell(sheet: XLSX.WorkSheet, row: number, col: number): Cell {
  const cell = sheet[XLSX.utils.encode_cell({ r: row, c: col })];
  if (!cell) return null;
  if (cell.t === 'e') return { error: cell.w ?? '#ERROR' };
  const value: unknown = cell.v;
  if (typeof value === 'string') return value.trim() === '' ? null : value;
  if (typeof value === 'number' || typeof value === 'boolean') return value;
  return null;
}

function toGrid(name: string, sheet: XLSX.WorkSheet): Grid {
  const ref = sheet['!ref'];
  if (!ref) return { name, rows: [], truncated: false };
  const range = XLSX.utils.decode_range(ref);
  const lastCol = Math.min(range.e.c, MAX_COLUMNS - 1);
  const lastRow = Math.min(range.e.r, MAX_ROWS_PER_SHEET - 1);
  const rows: Cell[][] = [];
  for (let r = 0; r <= lastRow; r++) {
    const row: Cell[] = [];
    for (let c = 0; c <= lastCol; c++) row.push(readCell(sheet, r, c));
    rows.push(row);
  }
  return { name, rows, truncated: range.e.r >= MAX_ROWS_PER_SHEET };
}

function lastSavedOf(workbook: XLSX.WorkBook): string | null {
  const modified: unknown = workbook.Props?.ModifiedDate;
  return modified instanceof Date && !Number.isNaN(modified.getTime()) ? modified.toISOString() : null;
}

export interface ReadWorkbook {
  readonly sheetNames: readonly string[];
  /** Workbook uses the 1904 date system (date serials start in 1904). */
  readonly date1904: boolean;
  /** Last-saved time stored in the file (ISO date-time), when present. */
  readonly lastSaved: string | null;
  /** Finds a sheet by its tolerant name; undefined when the workbook has no such sheet. */
  readonly grid: (name: string) => Grid | undefined;
}

function toBytes(input: WorkbookInput): Uint8Array {
  return input instanceof Uint8Array ? input : new Uint8Array(input);
}

/** Opens the archive; any parser failure on a file that passed the signature check means it is not a valid workbook. */
function parse(data: Uint8Array, options: XLSX.ParsingOptions): XLSX.WorkBook {
  try {
    return XLSX.read(data, { type: 'array', cellDates: false, cellNF: false, ...options });
  } catch {
    throw new ImportLimitError('NOT_XLSX', 'The file could not be read as an .xlsx workbook');
  }
}

/**
 * Parses the xlsx bytes. Dates stay serial numbers (cellDates off) so the conversion is ours and testable.
 * Limits (S-M1): size, zip signature, macros (R11, NOT_XLSX) and the real inflated size of every part are checked first;
 * only the `wanted` sheets are parsed, without formulas, HTML, styles, VBA or text rendering, and never more than
 * MAX_ROWS_PER_SHEET + 1 rows each.
 */
export function readWorkbook(input: WorkbookInput, wanted: readonly string[]): ReadWorkbook {
  const data = toBytes(input);
  assertReadable(data);
  assertArchiveLimits(data);
  assertInflatedLimits(data);
  const names = parse(data, { bookSheets: true }).SheetNames;
  const wantedKeys = new Set(wanted.map(normaliseSheetName));
  const sheets = names.filter((n) => wantedKeys.has(normaliseSheetName(n)));
  const workbook = parse(data, {
    sheets, sheetRows: MAX_ROWS_PER_SHEET + 1, cellFormula: false, cellHTML: false, cellStyles: false, bookVBA: false, cellText: false,
    bookFiles: true,
  });
  // A macro content type in [Content_Types].xml (the part itself was refused by the zip scan): NOT_XLSX (risk R11).
  assertNoMacroParts((workbook as { readonly files?: unknown }).files);
  const cache = new Map<string, Grid>();
  return {
    sheetNames: names,
    date1904: workbook.Workbook?.WBProps?.date1904 === true,
    lastSaved: lastSavedOf(workbook),
    grid(name: string): Grid | undefined {
      const wantedName = normaliseSheetName(name);
      const actual = names.find((n) => normaliseSheetName(n) === wantedName);
      if (actual === undefined) return undefined;
      const hit = cache.get(actual);
      if (hit) return hit;
      const sheet = workbook.Sheets[actual];
      if (!sheet) return undefined;
      const grid = toGrid(actual, sheet);
      cache.set(actual, grid);
      return grid;
    },
  };
}
