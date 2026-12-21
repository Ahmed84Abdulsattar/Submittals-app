import type { Worksheet } from 'exceljs';
import { MAX_WIDTH, shownDateLength, writtenCellOf } from './columns';
import type { MetaLine, SheetSpec } from './spec';
import { META_FONT, TITLE_FONT } from './styles';

/** The label column is at least this wide, so "Excel last saved" is never cut by its value. */
const LABEL_CAP = 30;

/** Makes the first column wide enough for the longest meta label. */
function fitLabels(sheet: Worksheet, meta: readonly MetaLine[]): void {
  const longest = Math.max(0, ...meta.map((m) => m.label.length));
  const column = sheet.getColumn(1);
  if (longest > 0) column.width = Math.max(column.width ?? 0, Math.min(LABEL_CAP, longest + 2));
}

/**
 * A date cannot spill into the next cell as text does: its cell is merged to the right until the date fits (the last
 * column is widened when even the whole row is too narrow).
 */
function roomForDate(sheet: Worksheet, row: number, kind: 'date' | 'dateTime', lastColumn: number): void {
  const needed = shownDateLength(kind) + 2;
  let end = 2;
  let width = sheet.getColumn(2).width ?? 10;
  while (width < needed && end < lastColumn) {
    end += 1;
    width += sheet.getColumn(end).width ?? 10;
  }
  if (width < needed) sheet.getColumn(end).width = Math.min(MAX_WIDTH, (sheet.getColumn(end).width ?? 10) + needed - width);
  if (end > 2) sheet.mergeCells(row, 2, row, end);
}

function metaLine(sheet: Worksheet, row: number, meta: MetaLine, timeZone: string, lastColumn: number): void {
  const label = sheet.getCell(row, 1);
  label.value = meta.label;
  label.font = META_FONT;
  const value = sheet.getCell(row, 2);
  const kind = meta.kind ?? 'dateTime';
  const written = writtenCellOf(meta.value, { kind: meta.value instanceof Date ? kind : 'text' }, timeZone);
  value.value = written.value;
  value.font = META_FONT;
  value.alignment = { horizontal: 'left' };
  if (written.numFmt !== undefined) value.numFmt = written.numFmt;
  if (written.value instanceof Date) roomForDate(sheet, row, kind, lastColumn);
}

/** Title and meta lines (label | value), then a blank row; returns the row number of the header. */
export function titleBlock(sheet: Worksheet, spec: SheetSpec, timeZone: string): number {
  let row = 1;
  if (spec.title !== undefined && spec.title !== '') {
    const cell = sheet.getCell(row, 1);
    cell.value = spec.title;
    cell.font = TITLE_FONT;
    sheet.getRow(row).height = 22;
    row += 1;
  }
  const meta = spec.meta ?? [];
  fitLabels(sheet, meta);
  for (const line of meta) {
    metaLine(sheet, row, line, timeZone, Math.max(2, spec.header.length));
    row += 1;
  }
  return row === 1 ? 1 : row + 1;
}
