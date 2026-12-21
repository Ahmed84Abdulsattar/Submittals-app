import type { PaperSize, Worksheet } from 'exceljs';
import type { SheetSpec } from './spec';

/** Excel paper size codes (exceljs's enum has no A3). */
const A4 = 9 as PaperSize;
const A3 = 8 as unknown as PaperSize;

/** A register wider than this (characters of column width, or columns) prints on A3. */
const WIDE_CHARACTERS = 180;
const WIDE_COLUMNS = 14;

/** Header / footer text is a format string: a literal `&` is written `&&`. */
const literal = (text: string): string => text.replace(/&/g, '&&');

/**
 * Print setup: one page wide, the header row repeated on every page, "Page n of m" and the sheet title in the footer.
 * Tables print landscape (A3 when wide), summaries portrait on A4.
 */
export function printSetup(sheet: Worksheet, spec: SheetSpec, headerRow: number, totalWidth: number): void {
  const summary = spec.layout === 'summary';
  const wide = !summary && (totalWidth > WIDE_CHARACTERS || spec.header.length > WIDE_COLUMNS);
  sheet.pageSetup = {
    orientation: summary ? 'portrait' : 'landscape',
    paperSize: wide ? A3 : A4,
    fitToPage: true,
    fitToWidth: 1,
    fitToHeight: 0,
    margins: { left: 0.4, right: 0.4, top: 0.5, bottom: 0.6, header: 0.3, footer: 0.3 },
    ...(summary ? {} : { printTitlesRow: `${headerRow}:${headerRow}` }),
  };
  const title = literal(spec.title ?? spec.name);
  // The space after the size code: a title starting with digits would otherwise be read as part of the font size.
  sheet.headerFooter = { oddFooter: `&L&8 ${title}&R&8 Page &P of &N` };
}
