import { Icon } from '../../icons/icon';
import type { Column, SortState } from './types';

interface StackSortProps<Row> {
  columns: readonly Column<Row>[];
  sort: SortState | null | undefined;
  onSort: (next: SortState | null) => void;
}

const CONTROL = 'ui-focus min-h-11 rounded-md border border-field-edge bg-field text-sm text-fg';

/**
 * Sorting of a stacked table (phones): ONE line above the rows, a select with the sortable columns and a button for
 * the direction. It replaces the header row there, which took three or four lines of boxed headers before the first
 * row. Shown below 640 px only (data-table-stack.css); both controls are named for screen readers.
 */
export function StackSort<Row>({ columns, sort, onSort }: StackSortProps<Row>) {
  const sortable = columns.filter((c) => c.sortable);
  if (sortable.length === 0) return null;
  const active = sortable.some((c) => c.id === sort?.columnId) ? sort : null;
  const descending = active?.direction === 'desc';
  return (
    <div className="ui-stack-sort items-center gap-2 border-b border-row px-4 py-2">
      <label className="flex min-w-0 flex-1 items-center gap-2 text-caption text-fg-muted">
        <span className="shrink-0">Sort by</span>
        <select
          className={`${CONTROL} min-w-0 flex-1 cursor-pointer px-3`}
          value={active?.columnId ?? ''}
          onChange={(e) => onSort(e.target.value === '' ? null : { columnId: e.target.value, direction: active?.direction ?? 'asc' })}
        >
          <option value="">Default order</option>
          {sortable.map((c) => (
            <option key={c.id} value={c.id}>
              {c.header}
            </option>
          ))}
        </select>
      </label>
      <button
        type="button"
        disabled={!active}
        aria-label={descending ? 'Descending. Change to ascending' : 'Ascending. Change to descending'}
        onClick={() => active && onSort({ columnId: active.columnId, direction: descending ? 'asc' : 'desc' })}
        className={`${CONTROL} inline-flex w-11 shrink-0 cursor-pointer items-center justify-center disabled:cursor-default disabled:opacity-50`}
      >
        <Icon name={descending ? 'sort-down' : 'sort-up'} size={18} />
      </button>
    </div>
  );
}
