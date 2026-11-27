import { normaliseSheetName, readWorkbook, type Grid, type WorkbookInput } from './sheet-reader';

/** A sheet of a workbook as the importer sees it (D39: the sheet list of the upload scan). */
export interface WorkbookSheetInfo {
  readonly name: string;
  /** Rows holding at least one value (header rows included), never more than MAX_ROWS_PER_SHEET. */
  readonly rows: number;
  /** The importer read the log rows from this sheet. */
  readonly used: boolean;
}

const filledRows = (grid: Grid | undefined): number =>
  grid === undefined ? 0 : grid.rows.filter((row) => row.some((cell) => cell !== null)).length;

/**
 * Every sheet of the workbook in workbook order, with its filled-row count; `usedSheet` (tolerant name match) is marked
 * `used`. Same read limits as the importers (size, archive, rows, 64 columns). An unreadable workbook gives an empty list.
 */
export function workbookSheets(input: WorkbookInput, usedSheet: string): WorkbookSheetInfo[] {
  try {
    const names = readWorkbook(input, []).sheetNames;
    const workbook = readWorkbook(input, names);
    const used = normaliseSheetName(usedSheet);
    return names.map((name) => ({
      name,
      rows: filledRows(workbook.grid(name)),
      used: normaliseSheetName(name) === used,
    }));
  } catch {
    return [];
  }
}
