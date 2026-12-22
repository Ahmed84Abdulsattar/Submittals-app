import { useId, useState, type ReactNode } from 'react';
import { Icon } from '../icons/icon';
import { cx } from '../lib/cx';
import { ScrollRegion } from '../lib/scroll-region';
import { EmptyState } from '../components/empty-state/empty-state';
import { ChartSkeleton } from '../components/feedback/skeleton-layouts';

export type ChartSkeletonKind = 'bars' | 'rows' | 'donut';
import { LegendPlacement } from './chart-legend';

export interface ChartTable {
  columns: readonly string[];
  rows: ReadonlyArray<ReadonlyArray<string | number>>;
}

export interface ChartContainerProps {
  title: string;
  /** One-sentence summary of what the chart shows (read by screen readers). */
  description: string;
  /** Same data as the chart, shown when the user picks "Show as table". Lists codes AND their descriptions. */
  table: ChartTable;
  /** Plot height in px (default 280). Ignored when `plot="auto"`. */
  height?: number;
  /** Cap the plot height in px (fixed plots), so a short chart does not leave a half-empty card. */
  maxHeight?: number;
  /** Tighter card: 16 px padding and a smaller gap under the header. */
  compact?: boolean;
  /** Centre the plot vertically when the card is stretched taller than its content (grid rows of equal height). */
  center?: boolean;
  /**
   * fixed (default): the plot is an image with a set height (recharts).
   * auto: the plot sizes itself and is a labelled group (HTML bars, never a nested scrollbar).
   */
  plot?: 'fixed' | 'auto';
  loading?: boolean;
  /** Data is being refetched: the previous render stays visible at 60 % opacity, no skeleton flash. */
  refetching?: boolean;
  /** Replaces the chart when there is no data. */
  empty?: boolean;
  /** Extra controls in the header toolbar, before the table toggle. */
  actions?: ReactNode;
  /** The chart's legend (see ChartLegend): v4 prints it once in the header end, next to the toggle, on one line. */
  legend?: ReactNode;
  /**
   * header (default, v4 section 14.2): the legend sits in the header end, 12 / 500 muted. row: the old row of chips
   * under the title (only where a chart has no letters and no Key on the page).
   */
  legendPlacement?: 'header' | 'row';
  /** Loading shape (v4: real gridlines with ghost marks at 12 %); default rows for `plot="auto"`, else bars. */
  skeleton?: ChartSkeletonKind;
  /** Below the plot, e.g. a "Show all (n)" button. */
  footer?: ReactNode;
  className?: string;
  children: ReactNode;
}

function ColumnHeaders({ columns }: { columns: readonly string[] }) {
  return (
    <tr>
      {columns.map((c, i) => (
        <th
          key={c}
          scope="col"
          className={cx(
            'sticky top-0 border-b border-row bg-card/96 px-2.5 py-2 text-xs font-semibold',
            i === 0 ? 'text-start' : 'text-end',
          )}
        >
          {c}
        </th>
      ))}
    </tr>
  );
}

function DataTableView({ table, caption }: { table: ChartTable; caption: string }) {
  return (
    <ScrollRegion label={`${caption} (table)`} className="max-h-[32rem]">
      <table className="w-full border-separate border-spacing-0 text-sm">
        <caption className="sr-only">{caption}</caption>
        <thead>
          <ColumnHeaders columns={table.columns} />
        </thead>
        <tbody>
          {table.rows.map((row, r) => (
            <tr key={r}>
              {row.map((cell, i) =>
                i === 0 ? (
                  <th
                    key={i}
                    scope="row"
                    className="border-b border-row px-2.5 py-2 text-start font-medium"
                  >
                    {cell}
                  </th>
                ) : (
                  <td key={i} className="border-b border-row px-2.5 py-2 text-end tabular-nums">
                    {cell}
                  </td>
                ),
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </ScrollRegion>
  );
}

interface ChartBodyProps extends Pick<
  ChartContainerProps,
  'title' | 'table' | 'loading' | 'empty' | 'children' | 'refetching' | 'center' | 'skeleton'
> {
  asTable: boolean;
  height: number;
  plot: 'fixed' | 'auto';
  idPrefix: string;
}

function Placeholder({ loading, height, skeleton }: { loading?: boolean; height: number; skeleton: ChartSkeletonKind }) {
  if (loading) return <ChartSkeleton kind={skeleton} height={height} />;
  return (
    <EmptyState
      title="No data to chart"
      description="Change the filters to see results."
      graphic={false}
    />
  );
}

function ChartBody(p: ChartBodyProps) {
  if (p.loading || p.empty) {
    const kind = p.skeleton ?? (p.plot === 'auto' ? 'rows' : 'bars');
    return <Placeholder loading={p.loading} height={p.height} skeleton={kind} />;
  }
  if (p.asTable) return <DataTableView table={p.table} caption={p.title} />;
  const fixed = p.plot === 'fixed';
  return (
    <div
      role={fixed ? 'img' : 'group'}
      aria-labelledby={`${p.idPrefix}-t`}
      aria-describedby={`${p.idPrefix}-d`}
      style={fixed ? { height: p.height } : undefined}
      className={cx(
        'transition-opacity duration-(--motion-base) ease-out',
        p.refetching && 'opacity-60',
        p.center && 'my-auto',
      )}
    >
      {p.children}
    </div>
  );
}

interface ToolbarProps {
  show: boolean;
  asTable: boolean;
  onToggle: () => void;
  actions?: ReactNode;
}

interface ViewButtonProps {
  label: string;
  icon: 'chart' | 'table';
  on: boolean;
  onClick: () => void;
}

function ViewButton({ label, icon, on, onClick }: ViewButtonProps) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      aria-pressed={on}
      onClick={on ? undefined : onClick}
      className={cx(
        'ui-focus ui-press relative inline-flex size-8 cursor-pointer items-center justify-center rounded-sm before:absolute before:-inset-1 before:content-[""]',
        on
          ? 'bg-card text-fg shadow-(--glass-shadow)'
          : 'ui-pop text-fg-muted hover:bg-tint-hover hover:text-fg active:bg-tint-press',
      )}
    >
      <Icon name={icon} size={16} />
    </button>
  );
}

/** Chart | Table: a two-segment icon toggle, both states always visible; the same track and segments as SegmentedControl. */
function Toolbar({ show, asTable, onToggle, actions }: ToolbarProps) {
  return (
    <div className="ms-auto flex min-w-0 max-w-full items-center justify-end gap-2">
      {actions}
      {show && (
        <div
          role="group"
          aria-label="View"
          className="inline-flex shrink-0 gap-0.5 rounded-md bg-tint p-0.5"
        >
          <ViewButton label="Show as chart" icon="chart" on={!asTable} onClick={onToggle} />
          <ViewButton label="Show as table" icon="table" on={asTable} onClick={onToggle} />
        </div>
      )}
    </div>
  );
}

function Heading({ id, title, description }: { id: string; title: string; description: string }) {
  return (
    <div className="min-w-0 flex-[1_1_12rem]">
      <h3 id={`${id}-t`} className="text-title font-semibold tracking-[-0.01em]">
        {title}
      </h3>
      <p id={`${id}-d`} className="text-pretty text-caption text-fg-muted">
        {description}
      </p>
    </div>
  );
}

/**
 * Frame for every chart: header (title, description; at its end the legend once, on one line, and an icon switch
 * that swaps the graphic for the same numbers as a table), then the plot with loading / empty / refetch
 * states. Screens use DonutChart, PercentBarChart, BarChart or ProgressChart, which wrap this.
 */
export function ChartContainer(props: ChartContainerProps) {
  const { title, description, plot = 'fixed', loading, empty } = props;
  const height = Math.min(props.height ?? 280, props.maxHeight ?? Infinity);
  const [asTable, setAsTable] = useState(false);
  const id = useId();
  const showLegend = !loading && !empty && !asTable;
  const headerLegend = (props.legendPlacement ?? 'header') === 'header';

  return (
    <figure
      aria-busy={loading || props.refetching || undefined}
      className={cx(
        'glass-card m-0 flex min-w-0 flex-col rounded-card p-4 text-fg',
        !props.compact && 'sm:p-6',
        props.className,
      )}
    >
      <figcaption
        // The header wraps instead of squeezing. The heading keeps at least 12rem; when the legend
        // and the Chart | Table switch do not fit beside it they move to a second line at the end (the legend was cut,
        // "Cumulative approv", and the description broke "counts / it.").
        className={cx('flex flex-wrap items-start justify-between gap-x-3 gap-y-2', props.compact ? 'mb-2' : 'mb-3')}
      >
        <Heading id={id} title={title} description={description} />
        <Toolbar
          show={!loading && !empty}
          asTable={asTable}
          onToggle={() => setAsTable((v) => !v)}
          actions={
            <>
              {headerLegend && showLegend && <LegendPlacement.Provider value="header">{props.legend}</LegendPlacement.Provider>}
              {props.actions}
            </>
          }
        />
      </figcaption>
      {!headerLegend && showLegend && props.legend}
      <ChartBody {...props} asTable={asTable} height={height} plot={plot} idPrefix={id} />
      {showLegend && props.footer}
    </figure>
  );
}
