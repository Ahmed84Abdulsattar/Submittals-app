import { useMemo, useState, type RefObject } from 'react';
import { cx } from '../lib/cx';
import { formatRate } from '../lib/format';
import { useElementWidth } from '../lib/use-element-width';
import { ChartContainer, type ChartContainerProps, type ChartTable } from './chart-container';
import { ChartLegend } from './chart-legend';
import { legendOf, type ChartRow } from './chart-parts';
import type { ChartSeries, ChartTarget, ValueFormatter } from './chart-theme';
import { segmentsOf, sortRows, tableOfShares, type PercentBarSort } from './percent-bar-data';
import { PercentRow, rowGrid, type PercentLabels } from './percent-bar-row';
import { ShowAll } from './show-all';

export type { PercentBarSort } from './percent-bar-data';

export interface PercentBarChartProps extends Pick<
  ChartContainerProps,
  'title' | 'description' | 'loading' | 'refetching' | 'actions' | 'className'
> {
  /**
   * One row per bar. Series keys hold unrounded fractions from the API (0.625); `totalKey` holds the
   * bar's count. Every bucket should be a series so bars total 100 %; a share that is missing simply stays empty.
   */
  data: readonly ChartRow[];
  categoryKey?: string;
  categoryLabel?: string;
  /** Segments, in stacking order. Give each a `code` (letters only in the legend and inside segments) and a `description`. */
  series: readonly ChartSeries[];
  /** Key of the bar's count in each row (default "total"); shown at the bar end and as a table column. */
  totalKey?: string;
  totalLabel?: string;
  /** Row order: given (default, e.g. template code order), total (largest first) or { key } (largest share of a series first). */
  sort?: PercentBarSort;
  /** Rows shown before "Show all (n)" (default 12). */
  limit?: number;
  /** Label that is always sorted last (default "Unassigned"). */
  unassignedLabel?: string;
  /** Dashed reference line as a fraction, e.g. { value: 0.1, label: "Target 10 %" }. */
  target?: ChartTarget;
  valueFormatter?: ValueFormatter;
  /** Kept for old callers; bars are always horizontal (labels above bars on phones). */
  horizontal?: boolean;
  /** Kept for old callers and ignored: the bars size the chart (no nested scrollbar). */
  height?: number;
  /**
   * Where the category names go: "auto" (default) beside the bars when the card is at least 28rem wide (a column of
   * 36 % of the card, 7.5rem to 17rem), above them in narrower cards; "above" always puts the name above its bar (4-column cards).
   */
  labels?: PercentLabels;
  /** Makes a bar clickable (Enter too): opens the rows it counts. Return undefined for a bar that opens nothing. */
  openRow?: (row: ChartRow) => (() => void) | undefined;
  /** The table behind "Show as table", when it says more than the shares of the bars (default: those shares). */
  table?: ChartTable;
}

const TICKS = ['0%', '25%', '50%', '75%', '100%'] as const;

function Axis({ plot, labels }: { plot: RefObject<HTMLDivElement | null>; labels: PercentLabels }) {
  return (
    <div aria-hidden="true" className={cx(rowGrid(labels), 'mt-1')}>
      <span className={labels === 'auto' ? 'hidden @[28rem]:block' : 'hidden'} />
      <div ref={plot} className="relative flex justify-between text-xs text-fg-muted">
        {TICKS.map((t, i) => (
          <span
            key={t}
            className={cx('whitespace-nowrap', i % 2 === 1 && 'hidden @[18rem]:inline')}
          >
            {t}
          </span>
        ))}
      </div>
      <span />
    </div>
  );
}

interface RowsProps {
  title: string;
  rows: readonly ChartRow[];
  series: readonly ChartSeries[];
  categoryKey: string;
  totalKey: string;
  plotWidth: number;
  format: ValueFormatter;
  target?: ChartTarget;
  labels: PercentLabels;
  openRow?: PercentBarChartProps['openRow'];
}

function Rows(p: RowsProps) {
  return (
    <div role="list" aria-label={p.title} className="flex flex-col">
      {p.rows.map((row, i) => (
        <PercentRow
          key={String(row[p.categoryKey])}
          label={String(row[p.categoryKey] ?? '')}
          total={Number(row[p.totalKey] ?? 0)}
          segments={segmentsOf(row, p.series)}
          plotWidth={p.plotWidth}
          index={i}
          format={p.format}
          target={p.target}
          labels={p.labels}
          onOpen={p.openRow?.(row)}
        />
      ))}
    </div>
  );
}

/**
 * 100 % stacked horizontal bars for breakdowns (group, discipline, category, location, subcontractor, project).
 * Letters-only legend under the title; one fixed label column (one line, ellipsis, full text in the tooltip and
 * the table); segment letters only where a segment is at least 28 px wide; the bar's count at its end;
 * the largest 12 rows with "Show all (n)". Hover or focus a bar for the tooltip; the table twin has codes and meanings.
 */
export function PercentBarChart(props: PercentBarChartProps) {
  const { data, series, target, sort = 'given', limit = 12, labels = 'auto' } = props;
  const { categoryKey = 'label', totalKey = 'total', valueFormatter = formatRate } = props;
  const [expanded, setExpanded] = useState(false);
  const [plot, plotWidth] = useElementWidth<HTMLDivElement>();
  const rows = useMemo(
    () => sortRows(data, sort, categoryKey, totalKey, props.unassignedLabel),
    [data, sort, categoryKey, totalKey, props.unassignedLabel],
  );
  const shares = tableOfShares({
    ...{ rows, series, categoryKey, totalKey, format: valueFormatter },
    categoryLabel: props.categoryLabel ?? 'Category',
    totalLabel: props.totalLabel ?? 'Total',
  });
  const more = rows.length > limit;
  return (
    <ChartContainer
      {...{ title: props.title, description: props.description, loading: props.loading }}
      {...{ refetching: props.refetching, actions: props.actions, className: props.className }}
      plot="auto"
      table={props.table ?? shares}
      empty={data.length === 0}
      legend={<ChartLegend items={legendOf(series, target)} />}
      footer={
        more && (
          <ShowAll open={expanded} count={rows.length} onToggle={() => setExpanded((v) => !v)} />
        )
      }
    >
      <div className="@container">
        <Rows
          {...{ title: props.title, series, categoryKey, totalKey, plotWidth, target, labels, openRow: props.openRow }}
          rows={expanded ? rows : rows.slice(0, limit)}
          format={valueFormatter}
        />
        <Axis plot={plot} labels={labels} />
      </div>
    </ChartContainer>
  );
}
