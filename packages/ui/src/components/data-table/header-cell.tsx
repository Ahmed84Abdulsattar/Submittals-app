import { cx } from '../../lib/cx';
import { useStackRole } from './stack';
import type { Column, SortDirection, SortState } from './types';

export const alignClass = { start: 'text-start', end: 'text-end', center: 'text-center' } as const;
export const hideBelowClass = {
  md: 'max-md:hidden',
  lg: 'max-lg:hidden',
  xl: 'max-xl:hidden',
  '2xl': 'max-2xl:hidden',
} as const;
/** The same breakpoints for a <col>: a hidden column is 0 wide (see Columns in data-table.tsx). */
export const collapseBelowClass = {
  md: 'max-md:w-0',
  lg: 'max-lg:w-0',
  xl: 'max-xl:w-0',
  '2xl': 'max-2xl:w-0',
} as const;

/** Both arrows are always visible (muted); the active direction is full strength. */
function SortIcon({ direction }: { direction?: SortDirection }) {
  const arrow = (d: string, on: boolean) => <path d={d} opacity={on ? 1 : 0.35} />;
  return (
    <svg
      width={16}
      height={16}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
      className="ui-icon shrink-0"
    >
      {arrow('M8 9l4-4 4 4', direction === 'asc')}
      {arrow('M8 15l4 4 4-4', direction === 'desc')}
    </svg>
  );
}

const ariaSort = { asc: 'ascending', desc: 'descending' } as const;

interface HeaderCellProps<Row> {
  column: Column<Row>;
  sort: SortState | null | undefined;
  /** Called with the next state in the cycle ascending, descending, none. */
  onSort: (next: SortState | null) => void;
  /** Sticky offset from the top of the scroll container or viewport (CSS length). */
  stickyTop?: string;
}

function nextSort(columnId: string, current: SortState | null | undefined): SortState | null {
  if (current?.columnId !== columnId) return { columnId, direction: 'asc' };
  return current.direction === 'asc' ? { columnId, direction: 'desc' } : null;
}

/** Sticky column header; sortable ones are buttons announcing aria-sort. */
export function HeaderCell<Row>({ column, sort, onSort, stickyTop }: HeaderCellProps<Row>) {
  const active = sort?.columnId === column.id ? sort : null;
  const align = alignClass[column.align ?? 'start'];
  const role = useStackRole('columnheader');
  return (
    <th
      role={role}
      scope="col"
      style={{ ...(stickyTop ? { top: stickyTop } : null), ...(column.width ? { width: column.width } : null) }}
      aria-sort={column.sortable ? (active ? ariaSort[active.direction] : 'none') : undefined}
      className={cx(
        'sticky top-0 z-10 ui-thead border-b border-head px-4 py-1.5 text-xs font-semibold uppercase tracking-[0.05em] text-fg-muted',
        column.wrapHeader ? 'whitespace-normal' : 'whitespace-nowrap',
        align,
        column.hideBelow && hideBelowClass[column.hideBelow],
        column.className,
      )}
    >
      {column.sortable ? (
        <button
          type="button"
          onClick={() => onSort(nextSort(column.id, sort))}
          className={cx(
            alignClass[column.align ?? 'start'],
            'ui-focus ui-press -mx-2 inline-flex min-h-9 cursor-pointer items-center gap-1 rounded-full px-3 uppercase tracking-[0.05em] hover:bg-tint hover:text-fg active:bg-tint-press',
          )}
        >
          {column.header}
          <SortIcon direction={active?.direction} />
        </button>
      ) : (
        (column.headerContent ?? column.header)
      )}
    </th>
  );
}
