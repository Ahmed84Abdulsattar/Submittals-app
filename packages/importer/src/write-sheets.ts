import * as XLSX from 'xlsx';

export interface SheetSpec {
  readonly name: string;
  readonly header: readonly string[];
  readonly rows: readonly (readonly (string | number | null)[])[];
}

const FORMULA_TRIGGER = /^[=+\-@\t\r]/;

/** Text that Excel would run as a formula (`=`, `+`, `-`, `@`, tab, CR first) is prefixed with `'` so it opens as text. */
export function neutraliseFormula(value: string | number | null): string | number | null {
  return typeof value === 'string' && FORMULA_TRIGGER.test(value) ? `'${value}` : value;
}

/** Plain sheets (header row + rows, values as shown in the app) to .xlsx bytes. Used by the register and month-end exports. */
export function writeWorkbook(sheets: readonly SheetSpec[]): Uint8Array {
  const book = XLSX.utils.book_new();
  for (const sheet of sheets) {
    const grid = [[...sheet.header], ...sheet.rows.map((r) => [...r])].map((row) => row.map(neutraliseFormula));
    XLSX.utils.book_append_sheet(book, XLSX.utils.aoa_to_sheet(grid), sheet.name.slice(0, 31));
  }
  const bytes: unknown = XLSX.write(book, { type: 'array', bookType: 'xlsx' });
  return bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes as ArrayBuffer);
}
