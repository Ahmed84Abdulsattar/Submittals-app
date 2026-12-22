import type { Cell, Workbook, Worksheet } from 'exceljs';
import { alignmentOf, columnsOf, linesIn, resolveCell, widthOf, writtenCellOf } from './columns';
import { statusTint } from './palette';
import { printSetup } from './print';
import type { ColumnSpec, SheetSpec } from './spec';
import { CELL_BORDER, CORRECTED_FILL, HEADER, SUMMARY_HEADER, ZEBRA_FILL, font, rowHeightFor, solid } from './styles';
import { titleBlock } from './title-block';

/** Letters Excel refuses in a sheet name. */
const BAD_NAME = /[[\]:*?/\\]/g;

/** A valid, unique tab name (31 characters at most). */
export function tabName(book: Workbook, wanted: string): string {
  const base = (wanted.replace(BAD_NAME, ' ').trim() || 'Sheet').slice(0, 31);
  let name = base;
  for (let n = 2; book.getWorksheet(name) !== undefined; n += 1) name = `${base.slice(0, 31 - `(${n})`.length - 1)} (${n})`;
  return name;
}

function headerRow(sheet: Worksheet, spec: SheetSpec, at: number, columns: readonly ColumnSpec[]): void {
  const style = spec.layout === 'summary' ? SUMMARY_HEADER : HEADER;
  let lines = 1;
  spec.header.forEach((text, i) => {
    const cell = sheet.getCell(at, i + 1);
    cell.value = text;
    cell.font = style.font;
    cell.fill = style.fill;
    cell.border = style.border;
    const horizontal = alignmentOf(columns[i]?.kind ?? 'text').horizontal;
    cell.alignment = { vertical: 'middle', horizontal, wrapText: true };
    lines = Math.max(lines, linesIn(text, sheet.getColumn(i + 1).width ?? 10));
  });
  sheet.getRow(at).height = rowHeightFor(lines);
}

/** Fill of a data cell: a status letter's tint, else the corrected amber, else the zebra stripe. */
function fillOf(cell: Cell, column: ColumnSpec, corrected: boolean, stripe: boolean): void {
  const tint = column.kind === 'code' || column.kind === 'status' ? statusTint(cell.value) : null;
  if (tint !== null) {
    cell.fill = solid(tint);
    cell.font = font({ bold: true });
  } else if (corrected) cell.fill = CORRECTED_FILL;
  else if (stripe) cell.fill = ZEBRA_FILL;
}

function dataRows(sheet: Worksheet, spec: SheetSpec, first: number, columns: readonly ColumnSpec[], timeZone: string): void {
  const summary = spec.layout === 'summary';
  spec.rows.forEach((values, r) => {
    const corrected = spec.correctedRows?.[r] === true;
    columns.forEach((own, i) => {
      const cell = sheet.getCell(first + r, i + 1);
      const { value, column } = resolveCell(values[i] ?? null, own);
      const written = writtenCellOf(value, column, timeZone, spec.quoteFormulaText === true);
      cell.value = written.value;
      if (written.numFmt !== undefined) cell.numFmt = written.numFmt;
      cell.font = font(summary && i === 0 ? { bold: true } : {});
      cell.alignment = alignmentOf(column.kind);
      cell.border = CELL_BORDER;
      fillOf(cell, column, corrected, !summary && r % 2 === 1);
    });
  });
}

/** One styled sheet: title block, header, rows, widths, frozen panes, filter and print setup. */
export function addSheet(book: Workbook, spec: SheetSpec, timeZone: string): void {
  const sheet = book.addWorksheet(tabName(book, spec.name));
  const columns = columnsOf(spec);
  columns.forEach((column, i) => {
    sheet.getColumn(i + 1).width = widthOf(spec, i, column);
  });
  const header = titleBlock(sheet, spec, timeZone);
  headerRow(sheet, spec, header, columns);
  dataRows(sheet, spec, header + 1, columns, timeZone);
  const table = spec.layout !== 'summary' && columns.length > 0;
  if (table) {
    sheet.views = [{ state: 'frozen', ySplit: header, xSplit: Math.min(spec.frozenColumns ?? 0, columns.length), showGridLines: false }];
    sheet.autoFilter = { from: { row: header, column: 1 }, to: { row: header + spec.rows.length, column: columns.length } };
  } else sheet.views = [{ showGridLines: false }];
  printSetup(sheet, spec, header, columns.reduce((sum, _, i) => sum + (sheet.getColumn(i + 1).width ?? 0), 0));
}
