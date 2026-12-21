import * as XLSX from 'xlsx';
import { addSheet } from './sheet';
import type { SheetSpec, WorkbookOptions } from './spec';
import { assertTimeZone } from './zone';

/**
 * The exports (register, month-end report, corrections) as a styled .xlsx: Innovo title block, slate header, frozen panes,
 * filter, real dates and numbers, status fills, print setup (docs/branding/brand-notes.md).
 * Every string is written as a string, so no cell is ever a formula whatever it starts with (= + - @).
 */
export async function writeWorkbook(sheets: readonly SheetSpec[], options: WorkbookOptions = {}): Promise<Uint8Array> {
  // Loaded on first use: the import paths (API, worker threads) never pay for it.
  const timeZone = options.timeZone ?? 'UTC';
  assertTimeZone(timeZone);
  const { default: ExcelJS } = await import('exceljs');
  const book = new ExcelJS.Workbook();
  const created = options.createdAt ?? new Date();
  book.creator = 'Innovo Submittals';
  book.lastModifiedBy = 'Innovo Submittals';
  book.created = created;
  book.modified = created;
  for (const sheet of sheets) addSheet(book, sheet, timeZone);
  const buffer = await book.xlsx.writeBuffer();
  return new Uint8Array(buffer);
}

/** A sheet of the plain writer: header + rows of text / numbers. */
export interface PlainSheet {
  readonly name: string;
  readonly header: readonly string[];
  readonly rows: readonly (readonly (string | number | null)[])[];
}

const FORMULA_TRIGGER = /^[=+\-@\t\r]/;

/** The plain writer keeps its old output exactly: text Excel would read as a formula gets a leading `'`. */
const plainText = (value: string | number | null): string | number | null =>
  typeof value === 'string' && FORMULA_TRIGGER.test(value) ? `'${value}` : value;

/**
 * NOT FOR EXPORTS. A plain, unstyled workbook (header row + rows) written synchronously with SheetJS, as `writeWorkbook`
 * did before 1.2.1: only for building INPUT files in tests (old-format logs, foreign files). Exports use `writeWorkbook`.
 */
export function writePlainWorkbook(sheets: readonly PlainSheet[]): Uint8Array {
  const book = XLSX.utils.book_new();
  for (const sheet of sheets) {
    const grid = [[...sheet.header], ...sheet.rows.map((r) => [...r])].map((row) => row.map(plainText));
    XLSX.utils.book_append_sheet(book, XLSX.utils.aoa_to_sheet(grid), sheet.name.slice(0, 31));
  }
  const bytes: unknown = XLSX.write(book, { type: 'array', bookType: 'xlsx' });
  return bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes as ArrayBuffer);
}
