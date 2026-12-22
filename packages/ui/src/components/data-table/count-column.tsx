import { Figure } from '../figure/figure';
import type { Column } from './types';

export interface CountColumnOptions<Row> {
  id: string;
  header: string;
  /** The count from the API for this row; null shows "–". */
  value: (row: Row) => number | null;
  /** CSS length for `layout="fixed"`, e.g. "7rem". */
  width?: string;
  /** Default true. */
  sortable?: boolean;
  /** Let the header take two lines (many narrow count columns side by side). */
  wrapHeader?: boolean;
  /** Extra class for the figure of one row, e.g. bold for a totals row. */
  emphasis?: (row: Row) => string | undefined;
}

/**
 * A column of whole counts as in Excel (detailed tabs show counts, not percentages): end-aligned, tabular figures,
 * zeros muted so the eye lands on the non-zero cells, sortable by default.
 */
export function countColumn<Row>(options: CountColumnOptions<Row>): Column<Row> {
  const { id, header, value, width, sortable = true, wrapHeader, emphasis } = options;
  return {
    id,
    header,
    align: 'end',
    sortable,
    width,
    wrapHeader,
    cell: (row) => <Figure value={value(row)} format="count" mutedZero className={emphasis?.(row)} />,
  };
}
