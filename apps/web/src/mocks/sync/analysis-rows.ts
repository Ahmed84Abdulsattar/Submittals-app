import type { AnalysisReviewRow, AnalysisSkippedRow } from '@innovo/contracts';
import type { ReviewRow, SkippedRow } from '@innovo/importer';

/** The rows the analysis lists (D30, D33): at most 100 of each, in file order. */
const MAX_ROWS_SHOWN = 100;

/** Rows without a Ref (MEP rows are counted apart, in `mepExcluded`). */
export const notMep = (skipped: readonly SkippedRow[]): SkippedRow[] =>
  skipped.filter((s) => s.reason !== 'MEP_EXCLUDED');

export const skippedOf = (sheet: string, skipped: readonly SkippedRow[]): AnalysisSkippedRow[] =>
  notMep(skipped)
    .slice(0, MAX_ROWS_SHOWN)
    .map((s) => ({
      sheet,
      row: Math.max(1, s.row),
      ref: s.ref,
      reason: s.reason,
      fields: [...s.fields],
    }));

/** D33: rows held for review after the commit (first 100). */
export const reviewOf = (sheet: string, review: readonly ReviewRow[]): AnalysisReviewRow[] =>
  review.slice(0, MAX_ROWS_SHOWN).map((r) => ({
    sheet,
    row: Math.max(1, r.row),
    ref: r.ref,
    fields: [...r.missing],
  }));
