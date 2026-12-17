import type { ReactNode } from 'react';

export type SortDirection = 'asc' | 'desc';

export interface SortState {
  columnId: string;
  direction: SortDirection;
}

export interface Column<Row> {
  /** Stable id; this is what onSortChange reports (map it to the API's sort field). */
  id: string;
  header: string;
  /** The header may take two lines: for many narrow figure columns side by side. */
  wrapHeader?: boolean;
  /** Rendered in the header cell instead of `header` (the select-all checkbox); `header` stays the column's name. */
  headerContent?: ReactNode;
  cell: (row: Row) => ReactNode;
  sortable?: boolean;
  align?: 'start' | 'end' | 'center';
  /** Tailwind width / min-width classes, e.g. "min-w-48". */
  className?: string;
  /**
   * Let long text wrap onto several lines (e.g. a title or description). Off by default: cells stay on
   * one line so rows are compact and wide tables scroll sideways inside the table.
   */
  wrap?: boolean;
  /**
   * v4 column sizing (use with `layout="fixed"`): a CSS length such as "7rem" or "48px". Columns without a width share
   * what is left (the flex column, e.g. Title), so the last column is never cut off.
   */
  width?: string;
  /** One line with an ellipsis; `cellTitle` gives the full text as a tooltip. */
  truncate?: boolean;
  /** Clamp wrapped text to this many lines (Register Title: 2). */
  clamp?: number;
  /** Full text for a truncated or clamped cell (native tooltip). */
  cellTitle?: (row: Row) => string | undefined;
  /** Hide the column below a breakpoint (e.g. 'xl' = below 1280 px; show its value in another cell's second line). */
  hideBelow?: 'md' | 'lg' | 'xl' | '2xl';
  /** A cell whose value is 0 (or the formatted "0") renders in fg-zero (66 % ink, AA), so the eye lands on the non-zero cells. */
  muteZero?: boolean;
  /**
   * Stacked rows (`stacked`, below 640 px): `title` heads the block in bold without a label (default: the first
   * column); `hide` leaves the column out there (its value is already part of another cell).
   */
  stack?: 'title' | 'hide';
}

/** A group header row ("i125 Marina Heights · Material") inserted before the first row of each group. */
export interface RowGroup {
  id: string;
  label: ReactNode;
}

export interface PaginationState {
  /** 1-based current page. */
  page: number;
  pageSize: number;
  /** Total rows across all pages (server count). */
  total: number;
  pageSizeOptions?: readonly number[];
  onPageChange: (page: number) => void;
  onPageSizeChange?: (pageSize: number) => void;
}

export interface DataTableProps<Row> {
  /** Accessible name of the table; also shown as a visually hidden caption. */
  caption: string;
  columns: readonly Column<Row>[];
  rows: readonly Row[];
  getRowId: (row: Row) => string;
  /** Controlled sort. Sorting is done by the caller (server side); the table only reports clicks. */
  sort?: SortState | null;
  onSortChange?: (sort: SortState | null) => void;
  pagination?: PaginationState;
  /** Makes rows clickable and keyboard activatable (Enter / Space). */
  onRowClick?: (row: Row) => void;
  /**
   * Trailing chevron column on clickable rows (default true when onRowClick is set): 40 % at rest, 100 % on row hover
   * and focus, with a visually hidden "Open" header so there is no empty header cell. Set false to opt out.
   */
  rowChevron?: boolean;
  /** Highlights this row (e.g. the one open in the drawer). */
  selectedRowId?: string | null;
  /** Filter slot rendered above the table (Input / Select / DatePicker controls). */
  toolbar?: ReactNode;
  loading?: boolean;
  /** Shown instead of rows when there are none and nothing is loading. */
  empty?: ReactNode;
  /** Tailwind max-height class for the scroll area, e.g. "max-h-80". Header stays sticky. */
  maxHeightClass?: string;
  /**
   * Size the scroll area to end inside the browser window, so the sticky header, the last rows and the
   * horizontal scrollbar are all visible without scrolling the page. Use it for the main list of a page.
   */
  fillViewport?: boolean;
  /**
   * region (default): the table scrolls inside its own focusable area with a sticky header.
   * page: no inner scroll area. The table grows with its rows and scrolls with the PAGE; the header is sticky to the
   * viewport (below `stickyOffset`). Only when the table is wider than its card does it get a sideways scroll area,
   * and then the header sticks to that area instead (CSS cannot do both). Ignores `maxHeightClass` and `fillViewport`.
   */
  scroll?: 'region' | 'page';
  /** page mode: distance from the viewport top where the header sticks, a CSS length such as "4rem" (room for a sticky filter bar). Default 0. */
  stickyOffset?: string;
  /** Show "Showing 1 to N of N" in the pagination bar (default true). */
  showSummary?: boolean;
  /**
   * fixed (v4): `table-layout: fixed` with the columns' `width`; the table fits its card instead of scrolling sideways
   * (it scrolls only below `minTableWidth`). auto (default): content sizes the columns.
   */
  layout?: 'auto' | 'fixed';
  /** fixed layout: below this width the table scrolls sideways instead of squeezing, e.g. "56rem". */
  minTableWidth?: string;
  /** Rows that keep their identity move to their new place on re-sort (FLIP, 320 ms). Default true. */
  flip?: boolean;
  /** League tables (re-rank): FLIP staggers 12 ms per row of distance. */
  reRank?: boolean;
  /** Inline row expansion (revision ribbon): content under the row, opened by `expandedRowIds`. */
  renderExpansion?: (row: Row) => ReactNode;
  expandedRowIds?: readonly string[];
  /** → on a focused row asks to expand it, ← to collapse it. */
  onExpandedChange?: (rowId: string, expanded: boolean) => void;
  /**
   * Phones (below 640 px): each row is a stacked block, the title column first and every other column as a line of
   * "label   value", instead of a table that scrolls sideways. Sorting is one line above the rows: a select and a direction button.
   */
  stacked?: boolean;
  /**
   * compact: 10 px between columns instead of 16 px (the outer edges keep 16 px), for tables of many figure columns
   * that must fit a 1366 px laptop without a sideways scroll (Packages, Register). Default: default.
   */
  density?: 'default' | 'compact';
  /** Group header rows (Files grouped by project and log): rows must already be ordered by group. */
  groupBy?: (row: Row) => RowGroup | null;
  /** Row checkboxes + the floating selection bar with bulk actions (Rows to review triage). `x` on a focused row toggles it. */
  selection?: TableSelection<Row>;
  /**
   * `card` (default outside a Card): the table is its own glass surface. Inside a Card the default is `none` (D54). `none`: no fill, edge or radius, for a table that is already
   * inside a card (Rows to review in File detail and Project settings); a glass card inside a glass card is never right.
   */
  surface?: 'card' | 'none';
  className?: string;
}

export interface TableSelection<Row> {
  /** Controlled: ids (getRowId) of the selected rows, across pages. */
  selectedIds: readonly string[];
  onChange: (ids: string[]) => void;
  /** Accessible name of a row checkbox, e.g. "Select MAR!34". */
  rowLabel: (row: Row) => string;
  /** Bulk actions shown in the bar once something is selected (Accept, Reject). */
  actions?: ReactNode;
  /** Default "n selected". */
  countLabel?: (n: number) => string;
  clearLabel?: string;
  selectAllLabel?: string;
}
