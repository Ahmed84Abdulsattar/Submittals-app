import { readExportSheets, type ExportSheet, type ExportedValue } from '@innovo/importer/fixtures';

/**
 * Reading the .xlsx exports in API tests (one helper for every export: register, corrections, month-end report).
 * The styled writer puts a title block above the table, so the header row is found by the autofilter (summary sheets:
 * after the title block), never assumed to be row 1. Cells come back typed: dates as Date, numbers as numbers.
 */
export type { ExportSheet, ExportedValue };

/** Every sheet of an export: name, title, meta lines, header and data rows. */
export async function exportSheets(bytes: Uint8Array): Promise<ExportSheet[]> {
  return readExportSheets(bytes);
}

/** Sheet name and number of data rows (title block and header excluded). */
export async function sheetCounts(bytes: Uint8Array): Promise<[string, number][]> {
  return (await exportSheets(bytes)).map((sheet) => [sheet.name, sheet.rows.length]);
}

/** The values of one column (by its header title) of a sheet. */
export function columnOf(sheet: ExportSheet, title: string): ExportedValue[] {
  const at = sheet.header.indexOf(title);
  if (at < 0) throw new Error(`No column "${title}" in sheet ${sheet.name}: ${sheet.header.join(', ')}`);
  return sheet.rows.map((row) => row[at] ?? null);
}

/** True when any data cell of any sheet holds exactly `text`. */
export function hasCell(sheets: readonly ExportSheet[], text: string): boolean {
  return sheets.some((sheet) => sheet.rows.some((row) => row.includes(text)));
}

/** The meta line's value under the title ("Project", "Period", "Exported"...); undefined when the sheet has none. */
export function metaOf(sheet: ExportSheet, label: string): ExportedValue | undefined {
  return sheet.meta.find((line) => line.label === label)?.value;
}
