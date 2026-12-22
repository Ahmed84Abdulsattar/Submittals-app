import { memo, useContext, type CSSProperties, type KeyboardEvent, type MouseEvent } from 'react';
import { Icon } from '../../icons/icon';
import { cx } from '../../lib/cx';
import { Skeleton } from '../feedback/spinner';
import { alignClass, hideBelowClass } from './header-cell';
import { StackContext, stackCellProps, stackTitleId, useStackRole } from './stack';
import type { Column } from './types';

const INTERACTIVE = 'a, button, input, select, textarea, label, [role="button"]';

interface BodyRowProps<Row> {
  row: Row;
  rowId: string;
  columns: readonly Column<Row>[];
  selected: boolean;
  onActivate?: (row: Row) => void;
  /** Trailing chevron column (40 % at rest, 100 % on hover and focus): the row opens something. */
  chevron?: boolean;
  /**
   * Set when the table has an expansion slot: → / ← ask to expand / collapse. No aria-expanded on the <tr> (not
   * allowed in a plain table, axe aria-conditional-attr): the expand button in the cell carries it.
   */
  onExpandedChange?: (rowId: string, expanded: boolean) => void;
}

/** Focus + click + Enter / Space handlers. Clicks on controls inside a cell do not activate the row. */
function rowHandlers<Row>(p: BodyRowProps<Row>) {
  const { row, onActivate, onExpandedChange, rowId } = p;
  if (!onActivate && !onExpandedChange) return {};
  return {
    tabIndex: 0,
    className: cx('ui-focus ui-nudge-host', onActivate && 'cursor-pointer active:bg-selected'),
    onClick: (e: MouseEvent<HTMLTableRowElement>) => {
      const inner = (e.target as HTMLElement).closest(INTERACTIVE);
      if (!inner || inner === e.currentTarget) onActivate?.(row);
    },
    onKeyDown: (e: KeyboardEvent<HTMLTableRowElement>) => {
      if (e.target !== e.currentTarget) return;
      if (onExpandedChange && (e.key === 'ArrowRight' || e.key === 'ArrowLeft')) {
        e.preventDefault();
        onExpandedChange(rowId, e.key === 'ArrowRight');
      } else if (onActivate && (e.key === 'Enter' || e.key === ' ')) {
        e.preventDefault();
        onActivate(row);
      }
    },
  };
}

/** Lines a cell may take: `clamp`, or 2 for a `truncate` column; 0 = no limit. */
function linesOf<Row>(column: Column<Row>): number {
  return column.clamp ?? (column.truncate ? 2 : 0);
}

/**
 * Clamp and mute-zero wrappers around a cell's content. Long text wraps onto its lines and is cut only after them, so
 * the full value is readable in the table itself (no hover tooltip, which touch and keyboard users never see).
 */
function CellContent<Row>({ column, row }: { column: Column<Row>; row: Row }) {
  const value = column.cell(row);
  // A formatted count ("0") counts too: tables format through formatCount before the cell renders.
  const muted = column.muteZero && (value === 0 || value === '0');
  const lines = linesOf(column);
  if (lines > 0) {
    const style = { WebkitLineClamp: lines, lineClamp: lines } as CSSProperties;
    return (
      <div style={style} className={cx('ui-clamp wrap-anywhere', muted && 'text-fg-zero')}>
        {value}
      </div>
    );
  }
  return muted ? <span className="text-fg-zero">{value}</span> : <>{value}</>;
}

export function cellClass<Row>(c: Column<Row>, extra?: string | false) {
  return cx(
    c.wrap || linesOf(c) > 0 ? 'whitespace-normal' : 'whitespace-nowrap',
    alignClass[c.align ?? 'start'],
    c.hideBelow && hideBelowClass[c.hideBelow],
    extra,
  );
}

/** The trailing chevron of a row that opens something: 40 % at rest, 100 % on row hover and focus. */
function ChevronCell() {
  return (
    <td className="ui-stack-chevron w-10 border-b border-row pe-3 text-end align-middle" aria-hidden="true">
      <Icon
        name="chevron-right"
        size={16}
        className="ui-nudge-end inline-block opacity-40 group-hover:opacity-100 group-focus-visible:opacity-100"
      />
    </td>
  );
}

/** Table row. With onActivate it is focusable and answers click, Enter and Space; with an expansion slot, → and ←. */
function BodyRowView<Row>(props: BodyRowProps<Row>) {
  const { row, rowId, columns, selected, chevron } = props;
  const interactive = rowHandlers(props);
  const stacked = useContext(StackContext);
  const titleId = stackTitleId(columns);
  const cellRole = useStackRole('cell');
  return (
    <tr
      role={useStackRole('row')}
      aria-current={selected || undefined}
      data-flip-key={rowId}
      {...interactive}
      className={cx('ui-row ui-tint group', selected && 'bg-selected', interactive.className)}
    >
      {columns.map((c, i) => (
        <td
          key={c.id}
          role={cellRole}
          {...stackCellProps(c, titleId, stacked)}
          className={cellClass(
            c,
            cx(
              'border-b border-row px-4 py-2 align-middle text-sm',
              i === 0 && 'border-s-2 border-s-transparent',
              i === 0 && selected && 'border-s-primary',
            ),
          )}
        >
          <CellContent column={c} row={row} />
        </td>
      ))}
      {chevron && <ChevronCell />}
    </tr>
  );
}

/**
 * Memoised: a row renders again only when its own props change (row object, id, columns, selected, handlers). Opening
 * the drawer from a 50-row page then repaints the two rows whose selection changed, not every cell of the page. The
 * callers must pass stable `columns`, `onRowClick` and `onExpandedChange` (useMemo / useCallback) for this to hold.
 */
export const BodyRow = memo(BodyRowView) as typeof BodyRowView;

/** Placeholder rows while data loads. At most this many placeholder rows: enough to show the layout, cheap enough to never starve the page. */
const MAX_SKELETON_ROWS = 10;

export function SkeletonRows({ columns, count, aligns }: { columns: number; count: number; aligns?: readonly string[] }) {
  return Array.from({ length: Math.min(count, MAX_SKELETON_ROWS) }, (_, r) => (
    <tr key={r} className="ui-skeleton-row">
      {Array.from({ length: columns }, (_, c) => (
        <td key={c} className="border-b border-row px-4 py-2">
          {/* v4: cell widths follow the column config, numbers short and at the end. */}
          <Skeleton className={aligns?.[c] === 'end' ? 'ms-auto h-4 w-10' : 'h-4 w-full max-w-40'} />
        </td>
      ))}
    </tr>
  ));
}
