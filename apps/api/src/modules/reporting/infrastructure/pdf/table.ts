import { CONTENT, PAGE } from './canvas';
import type { PdfDocument } from './document';

export interface TableColumn {
  readonly header: string;
  /** Share of the width; the columns add up to 1. */
  readonly share: number;
  readonly numeric?: boolean;
}

const ROW = 18;
const SIZE = 9;

function drawRow(doc: PdfDocument, columns: readonly TableColumn[], cells: readonly string[], head: boolean): void {
  const weight = head ? 'semibold' : 'regular';
  let x: number = PAGE.margin;
  columns.forEach(({ share, numeric = false }, i) => {
    const width = share * CONTENT;
    const text = doc.type.fit(cells[i] ?? '', width - 10, SIZE, weight);
    doc.canvas.text(text, numeric ? x + width - 4 : x + 4, doc.y + 12.5, { size: SIZE, weight, align: numeric ? 'end' : 'start', color: head ? 'muted' : 'slate' });
    x += width;
  });
  doc.space(ROW);
  doc.canvas.line(PAGE.margin, doc.y, CONTENT);
}

/** A plain table: one line per row, numbers at the right, the head again on every page. */
export function drawTable(doc: PdfDocument, columns: readonly TableColumn[], rows: readonly (readonly string[])[]): void {
  const head = () => drawRow(doc, columns, columns.map((c) => c.header), true);
  doc.ensure(ROW * 2);
  head();
  for (const cells of rows) {
    if (doc.ensure(ROW)) head();
    drawRow(doc, columns, cells, false);
  }
}
