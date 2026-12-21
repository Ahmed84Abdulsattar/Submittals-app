import type { Border, Borders, Fill, Font } from 'exceljs';
import { BORDER, BRAND, MUTED_TEXT, argb } from './palette';

/** Calibri: the brand fallback font (Poppins is not on most office PCs, docs/branding/brand-notes.md). */
const FONT_NAME = 'Calibri';
export const BODY_SIZE = 10;

export const solid = (hex: string): Fill => ({ type: 'pattern', pattern: 'solid', fgColor: { argb: argb(hex) } });

const line = (hex: string, style: Border['style'] = 'thin'): Partial<Border> => ({ style, color: { argb: argb(hex) } });

export const font = (over: Partial<Font> = {}): Partial<Font> => ({
  name: FONT_NAME,
  size: BODY_SIZE,
  color: { argb: argb(BRAND.slate) },
  ...over,
});

export const TITLE_FONT = font({ size: 14, bold: true });
export const META_FONT = font({ color: { argb: argb(MUTED_TEXT) } });

/** Table header: brand slate with white bold text. */
export const HEADER = {
  font: font({ bold: true, color: { argb: argb(BRAND.white) } }),
  fill: solid(BRAND.slate),
  border: { top: line(BRAND.slate), bottom: line(BRAND.slate), left: line(BORDER), right: line(BORDER) } as Partial<Borders>,
} as const;

/** Summary header: the lighter style (surface fill, slate bold text, a slate rule below). */
export const SUMMARY_HEADER = {
  font: font({ bold: true }),
  fill: solid(BRAND.surface),
  border: { bottom: line(BRAND.slate, 'medium') } as Partial<Borders>,
} as const;

export const CELL_BORDER: Partial<Borders> = { top: line(BORDER), bottom: line(BORDER), left: line(BORDER), right: line(BORDER) };

export const ZEBRA_FILL = solid(BRAND.surface);
export const CORRECTED_FILL = solid(BRAND.cream);

/** Points per line of 10 pt text, plus a little air. */
export const rowHeightFor = (lines: number): number => Math.min(409, Math.ceil(lines * 13.5 + 4));
