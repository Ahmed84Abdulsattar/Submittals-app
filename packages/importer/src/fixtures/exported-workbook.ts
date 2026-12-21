import type { Cell, Worksheet } from 'exceljs';

export type ExportedValue = string | number | boolean | Date | null;

/** One sheet of an export as a test sees it. */
export interface ExportedSheet {
  readonly name: string;
  /** 0-based index (in `rows`) of the header row: the first row of the autofilter; null for a sheet without one (summary). */
  readonly autoFilterRow: number | null;
  /** Every row from the first (row 1 = index 0), every column from A; empty and merged-away cells are null. */
  readonly rows: ExportedValue[][];
}

const ROW_OF_REF = /^[A-Z]+(\d+)/;

function autoFilterRowOf(sheet: Worksheet): number | null {
  const filter: unknown = sheet.autoFilter;
  const ref = typeof filter === 'string' ? filter : null;
  const row = ref === null ? null : ROW_OF_REF.exec(ref)?.[1];
  return row === undefined || row === null ? null : Number(row) - 1;
}

/** A cell value as plain data (a date stays a Date: its UTC parts are the digits Excel shows). */
function valueOf(cell: Cell): ExportedValue {
  if (cell.isMerged && cell.master !== cell) return null;
  const value: unknown = cell.value;
  if (value === null || value === undefined) return null;
  if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean' || value instanceof Date) return value;
  return cell.text;
}

/**
 * Test helper (`@innovo/importer/fixtures`): reads the bytes of a styled export back as plain rows, with the header row
 * found through the autofilter. apps/api and apps/web tests use it instead of a workbook library of their own.
 */
export async function readExportedWorkbook(bytes: Uint8Array): Promise<ExportedSheet[]> {
  const { default: ExcelJS } = await import('exceljs');
  const book = new ExcelJS.Workbook();
  await book.xlsx.load(bytes.slice().buffer as ArrayBuffer);
  return book.worksheets.map((sheet) => {
    const rows: ExportedValue[][] = [];
    for (let r = 1; r <= sheet.rowCount; r += 1) {
      const row = sheet.getRow(r);
      const cells: ExportedValue[] = [];
      for (let c = 1; c <= sheet.columnCount; c += 1) cells.push(valueOf(row.getCell(c)));
      rows.push(cells);
    }
    return { name: sheet.name, autoFilterRow: autoFilterRowOf(sheet), rows };
  });
}

/** One sheet of an export split the way it was written: title block, header row, data rows. */
export interface ExportSheet {
  readonly name: string;
  readonly title: string | null;
  readonly meta: readonly { readonly label: string; readonly value: ExportedValue }[];
  readonly header: readonly string[];
  /** Data rows, as wide as the header. */
  readonly rows: ExportedValue[][];
}

const isBlank = (row: readonly ExportedValue[]): boolean => row.every((v) => v === null);

/** The header row: the autofilter's first row, else (a summary) the row after the blank one that ends the title block. */
function headerIndexOf(sheet: ExportedSheet): number {
  if (sheet.autoFilterRow !== null) return sheet.autoFilterRow;
  const blank = sheet.rows.findIndex(isBlank);
  return blank > 0 && sheet.rows.slice(0, blank).every((row) => row.slice(2).every((v) => v === null)) ? blank + 1 : 0;
}

/** Splits an exported sheet into its title, meta lines (label | value), header and data rows. */
export function splitExportSheet(sheet: ExportedSheet): ExportSheet {
  const at = headerIndexOf(sheet);
  const block = sheet.rows.slice(0, Math.max(0, at - 1));
  const hasTitle = block.length > 0 && block[0]?.[1] === null;
  const header = (sheet.rows[at] ?? []).map((v) => (v === null ? '' : String(v)));
  while (header.length > 0 && header[header.length - 1] === '') header.pop();
  return {
    name: sheet.name,
    title: hasTitle ? String(block[0]?.[0] ?? '') : null,
    meta: block.slice(hasTitle ? 1 : 0).map((row) => ({ label: String(row[0] ?? ''), value: row[1] ?? null })),
    header,
    rows: sheet.rows.slice(at + 1).map((row) => row.slice(0, header.length)),
  };
}

/** Test helper: every sheet of an export as {name, title, meta, header, rows} (header row found by the autofilter). */
export async function readExportSheets(bytes: Uint8Array): Promise<ExportSheet[]> {
  return (await readExportedWorkbook(bytes)).map(splitExportSheet);
}
