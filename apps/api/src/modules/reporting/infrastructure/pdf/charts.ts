import type { BreakdownBar, MonthlyProgress, StatusShare } from '@innovo/contracts';
import { countText, percentText, shortMonth } from '../../application/export/format';
import { CONTENT, PAGE, type Color } from './canvas';
import type { PdfDocument } from './document';

const LABELS = 150;
const GAP = 2;

const STATUS_COLOR: Readonly<Record<string, Color>> = { A: 'teal', B: 'teal', C: 'coral', D: 'coral', UR: 'ocean', NS: 'sand' };

/** The parts of a bar in a fixed order: neighbours stay apart for colour-blind readers, and large parts carry their figure. */
const PARTS = [
  { key: 'approved', label: 'Approved', color: 'teal', ink: 'white' },
  { key: 'reviseOrRejected', label: 'Revise / rejected', color: 'coral', ink: 'slate' },
  { key: 'underReview', label: 'Under review', color: 'ocean', ink: 'white' },
  { key: 'notSubmitted', label: 'Not submitted', color: 'sand', ink: 'slate' },
  { key: 'other', label: 'Other', color: 'steel', ink: 'white' },
] as const;

function legend(doc: PdfDocument, items: readonly { readonly label: string; readonly color: Color }[]): void {
  let x: number = PAGE.margin;
  for (const { label, color } of items) {
    doc.canvas.rounded({ x, y: doc.y, width: 8, height: 8 }, color, 2);
    doc.canvas.text(label, x + 12, doc.y + 7.5, { size: 8.5, color: 'muted' });
    x += 12 + doc.type.width(label, 8.5) + 16;
  }
  doc.y += 18;
}

/** One bar per status: the share of all submittals, percent first. */
export function drawStatuses(doc: PdfDocument, statuses: readonly StatusShare[]): void {
  const largest = Math.max(...statuses.map((s) => s.rate ?? 0), 0.01);
  const room = CONTENT - LABELS - 90;
  for (const { status, description, count, rate } of statuses) {
    doc.ensure(18);
    doc.canvas.text(doc.type.fit(`${status}  ${description}`, LABELS - 8, 9), PAGE.margin, doc.y + 11, { size: 9 });
    const width = ((rate ?? 0) / largest) * room;
    doc.canvas.rounded({ x: PAGE.margin + LABELS, y: doc.y + 2, width, height: 12 }, STATUS_COLOR[status] ?? 'steel', 3, 'right');
    const x = PAGE.margin + LABELS + width + 6;
    const share = percentText(rate);
    doc.canvas.text(share, x, doc.y + 11, { size: 9, weight: 'semibold' });
    doc.canvas.text(countText(count), x + doc.type.width(share, 9, 'semibold') + 6, doc.y + 11, { size: 8.5, color: 'muted' });
    doc.y += 17;
  }
}

type Part = (typeof PARTS)[number];

function drawBar(doc: PdfDocument, bar: BreakdownBar, parts: readonly Part[]): void {
  const room = CONTENT - LABELS - 44;
  doc.canvas.text(doc.type.fit(bar.label, LABELS - 8, 9), PAGE.margin, doc.y + 11.5, { size: 9 });
  let x = PAGE.margin + LABELS;
  for (const { key, color, ink } of parts) {
    const rate = bar[key].rate ?? 0;
    const width = rate * room;
    if (width <= 0) continue;
    doc.canvas.rect({ x, y: doc.y + 1, width: Math.max(width - GAP, 0.75), height: 14 }, color);
    const label = `${Math.round(rate * 100)}%`;
    if (doc.type.width(label, 8, 'semibold') + 10 < width) doc.canvas.text(label, x + 4, doc.y + 11.5, { size: 8, weight: 'semibold', color: ink });
    x += width;
  }
  doc.canvas.text(countText(bar.total), PAGE.width - PAGE.margin, doc.y + 11.5, { size: 8.5, color: 'muted', align: 'end' });
  doc.y += 18.5;
}

/** One 100% bar per discipline, cut into what happened to its submittals. */
export function drawBreakdown(doc: PdfDocument, bars: readonly BreakdownBar[]): void {
  const parts = PARTS.filter(({ key }) => bars.some((bar) => bar[key].count > 0));
  legend(doc, parts);
  for (const bar of bars) {
    if (doc.ensure(19)) legend(doc, parts);
    drawBar(doc, bar, parts);
  }
}

const SERIES = [
  { key: 'submitted', label: 'Submitted', color: 'sky' },
  { key: 'approved', label: 'Approved', color: 'teal' },
] as const;
const PLOT = { height: 140, left: PAGE.margin + 30, width: CONTENT - 30 } as const;
export const PROGRESS_HEIGHT = PLOT.height + 50;

/** A step of 1, 2 or 5 times a power of ten, for about four lines: whole numbers on the axis. */
function stepFor(largest: number): number {
  const rough = Math.max(largest / 4, 1);
  const power = 10 ** Math.floor(Math.log10(rough));
  return [1, 2, 5].map((m) => m * power).find((step) => step >= rough) ?? 10 * power;
}

/** Grid lines with their numbers; answers how high a count is drawn. */
function drawAxis(doc: PdfDocument, base: number, largest: number): (count: number) => number {
  const step = stepFor(largest);
  const top = step * Math.ceil(largest / step);
  const heightOf = (count: number) => (count / top) * PLOT.height;
  for (let value = 0; value <= top; value += step) {
    const y = base - heightOf(value);
    doc.canvas.line(PLOT.left, y, PLOT.width);
    doc.canvas.text(countText(value), PLOT.left - 6, y + 3, { size: 8, color: 'muted', align: 'end' });
  }
  return heightOf;
}

/** Two columns per month. Only the report month carries its numbers; the axis says the rest. */
export function drawProgress(doc: PdfDocument, { months }: MonthlyProgress): void {
  legend(doc, SERIES);
  const base = doc.y + 10 + PLOT.height;
  const heightOf = drawAxis(doc, base, Math.max(...months.flatMap((m) => [m.submitted, m.approved]), 1));
  const band = PLOT.width / Math.max(months.length, 1);
  const width = Math.min(12, (band - 8) / 2);
  const centred = (text: string, x: number, y: number, size: number, strong: boolean) => {
    const style = strong ? ({ size, weight: 'semibold' } as const) : ({ size, color: 'muted' } as const);
    doc.canvas.text(text, x - doc.type.width(text, size, strong ? 'semibold' : 'regular') / 2, y, style);
  };
  months.forEach((month, i) => {
    const middle = PLOT.left + (i + 0.5) * band;
    SERIES.forEach(({ key, color }, s) => {
      const x = middle - width - GAP / 2 + s * (width + GAP);
      const height = heightOf(month[key]);
      doc.canvas.rounded({ x, y: base - height, width, height }, color, 3, 'top');
      if (i === months.length - 1 && month[key] > 0) centred(countText(month[key]), x + width / 2, base - height - 3, 8, true);
    });
    centred(shortMonth(month.month), middle, base + 12, 7.5, false);
  });
  doc.y = base + 20;
}
