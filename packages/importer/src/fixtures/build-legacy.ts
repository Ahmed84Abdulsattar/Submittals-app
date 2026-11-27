import * as XLSX from 'xlsx';
import type { LegacyField, LegacyProfile } from '../legacy/legacy-types';
import { isoToSerial, type FixtureValue } from '../unified/write-workbook';

/** One source row of a legacy log by field. ISO date strings in date fields are written as Excel serials. */
export type LegacyFixtureRow = Readonly<Partial<Record<LegacyField, FixtureValue>>>;

const DATE_FIELDS: ReadonlySet<LegacyField> = new Set(['dateSubmitted', 'dateReturned', 'dateReceivedFromSubcon']);

function cellValue(field: LegacyField, value: FixtureValue): string | number | null {
  if (value === null) return null;
  if (typeof value === 'object') return value.text;
  if (DATE_FIELDS.has(field) && typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value)) return isoToSerial(value);
  return value;
}

/**
 * Builds an anonymised legacy workbook for a profile: the profile's sheet, its header texts on the header row, and the
 * given rows from the first data row, in the profile's own columns. Test data only (the real logs are never committed).
 * A field whose column list is "G,P" is written to the first column.
 */
export function buildLegacyWorkbook(profile: LegacyProfile, rows: readonly LegacyFixtureRow[]): Uint8Array {
  const grid: (string | number | null)[][] = [];
  const put = (ref: string, value: string | number): void => {
    const cell = XLSX.utils.decode_cell(ref);
    while (grid.length <= cell.r) grid.push([]);
    const row = grid[cell.r] ?? [];
    while (row.length <= cell.c) row.push(null);
    row[cell.c] = value;
    grid[cell.r] = row;
  };
  const letterOf = (field: LegacyField): string | undefined => profile.columns[field]?.split(',')[0]?.trim();
  for (const [field, letters] of Object.entries(profile.columns) as [LegacyField, string][]) {
    put(`${letters.split(',')[0]?.trim() ?? 'A'}${profile.headerRow}`, profile.headers[field] ?? field);
  }
  rows.forEach((row, i) => {
    for (const [field, value] of Object.entries(row) as [LegacyField, FixtureValue][]) {
      const letter = letterOf(field);
      const cell = cellValue(field, value);
      if (letter !== undefined && cell !== null) put(`${letter}${profile.firstDataRow + i}`, cell);
    }
  });
  const book = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(book, XLSX.utils.aoa_to_sheet(grid), profile.sheet);
  return new Uint8Array(XLSX.write(book, { type: 'array', bookType: 'xlsx' }) as ArrayBuffer);
}
