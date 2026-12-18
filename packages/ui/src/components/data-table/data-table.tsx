import { useRef } from 'react';
import { EmptyState } from '../empty-state/empty-state';
import { cx } from '../../lib/cx';
import { useOnSurface } from '../../lib/surface';
import { useFlip } from '../../lib/use-flip';
import { useLastPage } from '../../lib/use-last-page';
import { PageScroll } from '../../lib/page-scroll';
import { ScrollRegion } from '../../lib/scroll-region';
import { BodyRow, SkeletonRows } from './body-row';
import { ExpansionRow } from './expansion-row';
import { HeaderCell, collapseBelowClass } from './header-cell';
import { Pagination } from './pagination';
import { SelectionBar, selectionColumn, useSelectionKey } from './selection';
import { StackContext, useStackRole } from './stack';
import { StackSort } from './stack-sort';
import type { Column, DataTableProps, RowGroup } from './types';
import { useSortFlash, type SortFlash } from './use-sort-flash';

const LOADING_ROWS = 8;
/** Space kept below a fillViewport table: page padding + footer, plus the pagination bar when shown. */
const RESERVE_BELOW = 80;
const PAGINATION_HEIGHT = 64;
/** Re-rank (section 14.3): 12 ms per row of distance at the 56 px row height. */
const RERANK_MS_PER_PX = 12 / 56;
/** A ref that never points at anything: turns FLIP off without breaking the rules of hooks. */
const NO_FLIP = { current: null };

interface TableHeadProps<Row> {
  columns: DataTableProps<Row>['columns'];
  sort: DataTableProps<Row>['sort'];
  onSort: DataTableProps<Row>['onSortChange'];
  stickyTop?: string;
  chevron?: boolean;
}

function TableHead<Row>({ columns, sort, onSort, stickyTop, chevron }: TableHeadProps<Row>) {
  const rowRole = useStackRole('row');
  const headRole = useStackRole('columnheader');
  return (
    <thead role={useStackRole('rowgroup')}>
      <tr role={rowRole}>
        {columns.map((c) => (
          <HeaderCell
            key={c.id}
            column={c}
            sort={sort}
            stickyTop={stickyTop}
            onSort={(next) => onSort?.(next)}
          />
        ))}
        {chevron && (
          <th
            role={headRole}
            scope="col"
            className="ui-thead sticky top-0 z-10 w-10 border-b border-head"
            style={stickyTop ? { top: stickyTop } : undefined}
          >
            <span className="sr-only">Open</span>
          </th>
        )}
      </tr>
    </thead>
  );
}

/** One page of rows, with group header rows and inline expansions; rows that keep their id FLIP to new places. */
function TableBody<Row>({ props }: { props: DataTableProps<Row> }) {
  const { columns, rows, getRowId, selectedRowId, onRowClick, pagination, loading, sort } = props;
  const body = useRef<HTMLTableSectionElement>(null);
  const flash = useSortFlash(sort, rows);
  const flip = props.flip !== false;
  useFlip(flip ? body : NO_FLIP, props.reRank ? { staggerPerPx: RERANK_MS_PER_PX } : undefined);
  const chevron = Boolean(onRowClick) && props.rowChevron !== false;
  const span = columns.length + (chevron ? 1 : 0);
  const role = useStackRole('rowgroup');
  if (loading) {
    return (
      <tbody role={role}>
        <SkeletonRows columns={span} count={pagination?.pageSize ?? LOADING_ROWS} aligns={columns.map((c) => c.align ?? 'start')} />
      </tbody>
    );
  }
  return (
    <tbody ref={body} role={role}>
      {rows.map((row, index) => (
        <RowBlock
          key={getRowId(row)}
          props={props}
          row={row}
          previous={index > 0 ? rows[index - 1] : undefined}
          span={span}
          chevron={chevron}
          flash={flash}
          selected={selectedRowId === getRowId(row)}
          onActivate={onRowClick}
        />
      ))}
    </tbody>
  );
}

interface RowBlockProps<Row> {
  props: DataTableProps<Row>;
  row: Row;
  previous?: Row;
  span: number;
  chevron: boolean;
  flash: SortFlash | null;
  selected: boolean;
  onActivate?: (row: Row) => void;
}

/** A row with its group header (when the group starts here) and its inline expansion. */
function RowBlock<Row>({ props, row, previous, span, ...rest }: RowBlockProps<Row>) {
  const id = props.getRowId(row);
  const group = props.groupBy?.(row) ?? null;
  const before = previous === undefined ? null : (props.groupBy?.(previous) ?? null);
  const expanded = props.expandedRowIds?.includes(id) ?? false;
  return (
    <>
      {group && group.id !== before?.id && <GroupRow group={group} colSpan={span} />}
      <BodyRow
        {...rest}
        row={row}
        rowId={id}
        columns={props.columns}
        onExpandedChange={props.renderExpansion ? props.onExpandedChange : undefined}
      />
      {props.renderExpansion && (
        <ExpansionRow id={`${id}-expansion`} expanded={expanded} colSpan={span}>
          {props.renderExpansion(row)}
        </ExpansionRow>
      )}
    </>
  );
}

/** "i125 Marina Heights · Material": 13 / 600, a group header for the rows under it. */
function GroupRow({ group, colSpan }: { group: RowGroup; colSpan: number }) {
  const cellRole = useStackRole('rowheader');
  return (
    <tr role={useStackRole('row')} className="ui-group-row" data-flip-key={`group-${group.id}`}>
      <th role={cellRole} scope="colgroup" colSpan={colSpan} className="border-b border-row px-4 pt-5 pb-2 text-start text-caption font-semibold text-fg">
        {group.label}
      </th>
    </tr>
  );
}

const BREAKPOINT_ORDER = ['2xl', 'xl', 'lg', 'md'] as const;

/**
 * Empty columns for the hidden ones (audit 2026-11-23): a group header row spans every column, but a `hideBelow` cell
 * is display:none, so it leaves the table grid and the visible cells pack to the start. The spare grid columns are
 * the LAST ones and, without a width, took an equal share of the free width (Users at 360 showed only the avatar).
 * The last n <col>s are 0 wide below the breakpoint at which n columns are hidden.
 */
function Columns<Row>({ columns, chevron }: { columns: readonly Column<Row>[]; chevron: boolean }) {
  const hidden = columns
    .flatMap((c) => (c.hideBelow ? [c.hideBelow] : []))
    .sort((a, b) => BREAKPOINT_ORDER.indexOf(a) - BREAKPOINT_ORDER.indexOf(b));
  if (hidden.length === 0) return null;
  const total = columns.length + (chevron ? 1 : 0);
  return (
    <colgroup>
      {Array.from({ length: total }, (_, i) => {
        const fromEnd = total - 1 - i;
        const below = hidden[fromEnd];
        return <col key={i} className={below ? collapseBelowClass[below] : undefined} />;
      })}
    </colgroup>
  );
}

const noSort = (): void => undefined;

function TableView<Row>({ props, stickyTop }: { props: DataTableProps<Row>; stickyTop?: string }) {
  const { caption, columns, sort, onSortChange, loading, rows, empty } = props;
  const showEmpty = !loading && rows.length === 0;
  const fixed = props.layout === 'fixed';
  const stacked = props.stacked === true;
  return (
    <StackContext.Provider value={stacked}>
      {stacked && <StackSort columns={columns} sort={sort} onSort={onSortChange ?? noSort} />}
      {/* Stacked, the head is hidden: without rows the table would hold no row at all (axe aria-required-children). */}
      {stacked && showEmpty ? null : <table
        role={stacked ? 'table' : undefined}
        aria-busy={loading || undefined}
        data-sortable={stacked ? columns.some((c) => c.sortable) : undefined}
        style={fixed && props.minTableWidth ? { minWidth: props.minTableWidth } : undefined}
        className={cx('w-full border-separate border-spacing-0', fixed && 'table-fixed', stacked && 'ui-stack', props.density === 'compact' && 'ui-compact')}
      >
        <caption className="sr-only">{caption}</caption>
        <Columns columns={columns} chevron={Boolean(props.onRowClick) && props.rowChevron !== false} />
        <TableHead
          columns={columns}
          sort={sort}
          onSort={onSortChange}
          stickyTop={stickyTop}
          chevron={Boolean(props.onRowClick) && props.rowChevron !== false}
        />
        <TableBody props={props} />
      </table>}
      {showEmpty &&
        (empty ?? (
          <EmptyState title="No results" description="Try changing or clearing the filters." />
        ))}
    </StackContext.Provider>
  );
}

/**
 * Data grid for the register and other long lists. Sorting and paging are controlled (server side);
 * the table renders the current page and a sticky header whose shadow appears once rows are under it. v4: rows move
 * to their new places on re-sort (FLIP) and the sorted column flashes a 6 % tint; `layout="fixed"` with column
 * widths keeps the last column visible; `renderExpansion` opens a row inline; `groupBy` adds group header rows. By default the body scrolls both ways inside the table
 * (a focusable region); with `scroll="page"` it scrolls with the page and the header sticks to the viewport.
 */
export function DataTable<Row>(given: DataTableProps<Row>) {
  const sel = given.selection;
  const surface = useRef<HTMLDivElement>(null);
  const onSurface = useOnSurface();
  useSelectionKey(surface, sel);
  const turning = useLastPage(given.pagination, given.rows.length, given.loading);
  const columns = sel ? [selectionColumn(sel, given.rows, given.getRowId), ...given.columns] : given.columns;
  const props = { ...given, columns, loading: given.loading || turning };
  const { caption, pagination, toolbar, maxHeightClass, fillViewport, className } = props;
  const { scroll = 'region', stickyOffset, showSummary } = props;
  const fitReserve = fillViewport
    ? RESERVE_BELOW + (pagination ? PAGINATION_HEIGHT : 0)
    : undefined;
  const label = `${caption} (scrollable)`;

  return (
    <div className={cx('min-w-0 text-fg', (props.surface ?? (onSurface ? 'none' : 'card')) === 'card' && 'glass-card rounded-card', className)} ref={surface}>
      {toolbar && (
        <div className="flex flex-wrap items-end gap-3 border-b border-row p-4">{toolbar}</div>
      )}
      {scroll === 'page' ? (
        <PageScroll label={label} offset={stickyOffset}>
          <TableView props={props} stickyTop="var(--ui-sticky-top)" />
        </PageScroll>
      ) : (
        <ScrollRegion label={label} className={maxHeightClass} fitReserve={fitReserve}>
          <TableView props={props} />
        </ScrollRegion>
      )}
      {sel && (
        <SelectionBar count={sel.selectedIds.length} actions={sel.actions} onClear={() => sel.onChange([])} countLabel={sel.countLabel} clearLabel={sel.clearLabel} className="mb-4" />
      )}
      {pagination && pagination.total > pagination.pageSize && <Pagination {...pagination} showSummary={showSummary} />}
    </div>
  );
}
