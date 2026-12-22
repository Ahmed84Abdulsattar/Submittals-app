/** What an export sheet holds. Every field beyond name / header / rows is optional (older specs keep working). */

export type PlainValue = string | number | Date | null;

/** One cell written as another kind than its column (e.g. a percent row in a label / value sheet). */
export interface TypedCell {
  readonly value: PlainValue;
  readonly kind: ColumnKind;
  readonly format?: string;
}

export type CellValue = PlainValue | TypedCell;

/**
 * How a column is written (formats as the app shows them: "19 Oct 2026", "19 Oct 2026 · 09:00", "62.5%"):
 * - date: a Date (its calendar day: the UTC parts, so pass midnight UTC) or 'YYYY-MM-DD'.
 * - dateTime: a Date or an ISO text with Z / offset (an instant, shown in the workbook's time zone), or
 *   'YYYY-MM-DD HH:mm[:ss]' / 'YYYY-MM-DDTHH:mm[:ss]' without offset (already wall-clock, written as is).
 * - int / decimal: numbers, right-aligned.
 * - percent: the fraction as packages/domain gives it (0.625); rounded as the app rounds (en-GB, half away from zero,
 *   decimals of the format), so Excel shows exactly the app's text.
 * - code / status: a status letter (A B C D E TR UR NS) gets its light status fill; flag: 'Yes' / '' centred.
 * - text / longText: as given (longText wraps at 50 characters).
 * A value that does not fit its kind ('-', '2026-02-30', '–') is written as text.
 */
export type ColumnKind = 'text' | 'longText' | 'date' | 'dateTime' | 'int' | 'decimal' | 'percent' | 'code' | 'status' | 'flag';

export interface ColumnSpec {
  readonly kind: ColumnKind;
  /** Width in characters; by default from the content, 8 to 50 (longText 50). */
  readonly width?: number;
  /** Excel number format instead of the kind's default (e.g. '0%', '0.00'); a percent is rounded to its decimals. */
  readonly format?: string;
}

/** A muted line under the title: label in the first column, value next to it ("Exported", a real date-time cell). */
export interface MetaLine {
  readonly label: string;
  readonly value: string | Date;
  /** How a Date value is written; default 'dateTime'. */
  readonly kind?: 'date' | 'dateTime';
}

export interface SheetSpec {
  /** Sheet tab (cut to 31 characters). */
  readonly name: string;
  readonly header: readonly string[];
  readonly rows: readonly (readonly CellValue[])[];
  /** Bold line on top, e.g. "i128 · Shop Drawing register"; also printed in the footer. */
  readonly title?: string;
  readonly meta?: readonly MetaLine[];
  /** Same order as `header`; a missing entry is 'text'. */
  readonly columns?: readonly ColumnSpec[];
  /** Columns frozen at the left (e.g. 2 for Ref + Rev); default 0. */
  readonly frozenColumns?: number;
  /** Same index as `rows`: true marks the row "corrected in app" (light amber). */
  readonly correctedRows?: readonly boolean[];
  /** 'summary': a label / value sheet with a lighter style (no filter, no frozen panes). Default 'table'. */
  readonly layout?: 'table' | 'summary';
  /**
   * Data cells whose text starts with = + - @ tab or CR get a leading apostrophe, so a CSV copy of the file cannot turn
   * them into formulas (register and corrections exports). Default false: the text is written unchanged.
   */
  readonly quoteFormulaText?: boolean;
}

export interface WorkbookOptions {
  /** Workbook "created" property; default now. */
  readonly createdAt?: Date;
  /** IANA business time zone (e.g. 'Asia/Dubai') for instants in dateTime cells; default 'UTC'. */
  readonly timeZone?: string;
}
