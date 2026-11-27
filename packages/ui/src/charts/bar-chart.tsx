import { useMemo, useState } from 'react';
import {
  Bar,
  BarChart as RBarChart,
  CartesianGrid,
  Cell,
  LabelList,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { inLens, useStatusLens } from '../lib/status-lens';
import { useElementWidth } from '../lib/use-element-width';
import { ChartContainer, type ChartContainerProps } from './chart-container';
import { ChartLegend } from './chart-legend';
import {
  categoryAxis,
  legendOf,
  plotMargin,
  tableOf,
  targetLine,
  truncateLabel,
  valueAxis,
  valueDomain,
  type ChartRow,
} from './chart-parts';
import {
  axisStyle,
  chartColor,
  useChartMotion,
  type ChartMotion,
  gridStroke,
  plainNumber,
  surfaceStroke,
  tooltipStyle,
  type ChartColorKey,
  type ChartSeries,
  type ChartTarget,
  type ValueFormatter,
} from './chart-theme';
import { sortRows } from './percent-bar-data';
import { ShowAll } from './show-all';
import { CUT_MARGIN_TOP, cutRows, cutSeries, labelledTargetLine, wholeValue } from './bar-target-cut';

export type { ChartRow } from './chart-parts';

export interface BarChartProps extends Pick<
  ChartContainerProps,
  | 'title'
  | 'description'
  | 'loading'
  | 'refetching'
  | 'actions'
  | 'className'
  | 'height'
  | 'maxHeight'
  | 'compact'
  | 'center'
> {
  data: readonly ChartRow[];
  /** Key of the category label in each row (default "label"). */
  categoryKey?: string;
  /** Column header for the category in the table fallback. */
  categoryLabel?: string;
  series: readonly ChartSeries[];
  /** Stack the series instead of grouping them side by side. */
  stacked?: boolean;
  /** Bars run left to right with the categories down the side (best for long names). */
  horizontal?: boolean;
  /** Dashed reference line, e.g. { value: 10, label: "Target 10%" }. */
  target?: ChartTarget;
  /**
   * Emphasis form for one series against the target: bars above it use `above`, the rest `below`
   * (rejection chart: C above the target, steel below). Needs `target`.
   * v4 `cut` (default): each bar of the first series is split at the target, only the part beyond it in `above`;
   * the target line carries its label and the legend row is dropped. `whole`: the v3 form, whole bars recoloured.
   */
  emphasis?: {
    above: ChartColorKey;
    below: ChartColorKey;
    mode?: 'cut' | 'whole';
    /** Legend text for the two colours (default "Above target" / "Within target"). */
    aboveLabel?: string;
    belowLabel?: string;
  };
  /** given (default, template order) or value (largest first by the first series; "Unassigned" always last). */
  sort?: 'given' | 'value';
  /** Rows shown before "Show all (n)" (horizontal charts, default 12). */
  limit?: number;
  /** Print the value at the end of each bar (instead of in the label). */
  endLabels?: boolean;
  valueFormatter?: ValueFormatter;
  /** Axis ticks (default: valueFormatter). Ticks are whole numbers ("25%"), values keep their precision ("9.7%"). */
  tickFormatter?: ValueFormatter;
}

interface PlotProps extends Pick<
  BarChartProps,
  'data' | 'series' | 'stacked' | 'horizontal' | 'target' | 'emphasis' | 'endLabels'
> {
  categoryKey: string;
  valueFormatter: ValueFormatter;
  tickFormatter?: ValueFormatter;
  /** Width of the label column in px: 176 desktop, 120 tablet, 96 phone. */
  labelWidth: number;
}

const BAR = 16;

/** The target-cut form is on (emphasis + target, mode not `whole`). */
const isCut = (p: Pick<BarChartProps, 'emphasis' | 'target'>) => Boolean(p.emphasis && p.target && p.emphasis.mode !== 'whole');

/** Per-bar colours for the whole-bar emphasis form: above the target in `above`, the rest in `below`. */
function emphasisCells(p: PlotProps, s: ChartSeries) {
  const { emphasis, target } = p;
  if (!emphasis || !target || isCut(p)) return null;
  return p.data.map((row, r) => {
    const key = Number(row[s.key]) > target.value ? emphasis.above : emphasis.below;
    return <Cell key={r} fill={chartColor[key]} />;
  });
}

function barSeries(p: PlotProps, motion: ChartMotion, lens: readonly string[] | null) {
  const [first, ...rest] = p.series;
  if (isCut(p) && first && p.emphasis) {
    const cut = { rows: p.data, series: first, below: p.emphasis.below, above: p.emphasis.above, barSize: BAR };
    return [...cutSeries({ ...cut, horizontal: Boolean(p.horizontal), motion, lens }), ...plainBars({ ...p, series: rest }, motion, lens, 1)];
  }
  return plainBars(p, motion, lens, 0);
}

function plainBars(p: PlotProps, motion: ChartMotion, lens: readonly string[] | null, offset: number) {
  return p.series.map((s, j) => ({ s, i: j + offset })).map(({ s, i }) => (
    <Bar
      key={s.key}
      dataKey={s.key}
      name={s.label}
      fill={chartColor[s.color]}
      opacity={s.code && !inLens(lens, s.code) ? 0.24 : 1}
      stackId={p.stacked ? 'stack' : undefined}
      stroke={surfaceStroke}
      strokeWidth={2}
      barSize={BAR}
      radius={p.stacked ? 0 : p.horizontal ? [0, 6, 6, 0] : [6, 6, 0, 0]}
      {...motion}
    >
      {i === 0 && emphasisCells(p, s)}
      {p.endLabels && !p.horizontal && (
        <LabelList
          dataKey={s.key}
          position={p.horizontal ? 'right' : 'top'}
          formatter={(v: unknown) => p.valueFormatter(Number(v))}
          fill={axisStyle.tick.fill}
          fontSize={12}
        />
      )}
    </Bar>
  ));
}

/**
 * Values at the end of horizontal bars sit in their own right-hand column, so a value label can never land on the
 * dashed target line or on a neighbouring bar.
 */
function valueColumn(p: PlotProps) {
  if (!p.endLabels || !p.horizontal) return null;
  const first = p.series[0]?.key ?? '';
  const byLabel = new Map(p.data.map((r) => [String(r[p.categoryKey]), Number(r[first])]));
  return (
    <YAxis
      yAxisId="values"
      orientation="right"
      type="category"
      dataKey={p.categoryKey}
      width={60}
      axisLine={false}
      tickLine={false}
      tick={{ ...axisStyle.tick, fontWeight: 500 }}
      tickFormatter={(v: string) => p.valueFormatter(byLabel.get(String(v)) ?? 0)}
    />
  );
}

/** Axis props: the category axis truncates labels to its column, the value axis starts at zero. */
function axesOf(p: PlotProps) {
  const chars = Math.floor((p.labelWidth - 8) / 6.4);
  const category = {
    ...categoryAxis(p.categoryKey),
    tickFormatter: (v: string) => truncateLabel(String(v), chars),
    axisLine: axisStyle.line,
  };
  return { category, value: { ...valueAxis(p.tickFormatter ?? p.valueFormatter), domain: valueDomain(p.target) } };
}

function BarPlot(props: PlotProps) {
  const motion = useChartMotion();
  const lens = useStatusLens()?.lens ?? null;
  const cut = isCut(props);
  const firstKey = props.series[0]?.key ?? '';
  const p = cut && props.target ? { ...props, data: cutRows(props.data, firstKey, props.target.value) } : props;
  const { category, value } = axesOf(p);
  return (
    <ResponsiveContainer width="100%" height="100%" minWidth={0} debounce={100}>
      <RBarChart
        data={[...p.data]}
        layout={p.horizontal ? 'vertical' : 'horizontal'}
        accessibilityLayer={false}
        margin={cut ? { ...plotMargin, top: CUT_MARGIN_TOP } : plotMargin}
        barCategoryGap={p.horizontal ? 8 : '20%'}
      >
        <CartesianGrid
          stroke={gridStroke}
          vertical={Boolean(p.horizontal)}
          horizontal={!p.horizontal}
        />
        {p.horizontal ? <XAxis {...value} /> : <XAxis {...category} />}
        {p.horizontal ? (
          <YAxis {...category} width={p.labelWidth} />
        ) : (
          <YAxis {...value} width={48} />
        )}
        <Tooltip
          {...tooltipStyle}
          cursor={{ fill: 'var(--bg-hover)' }}
          formatter={(v, _name, item) => p.valueFormatter(wholeValue(v, item, firstKey))}
        />
        {valueColumn(p)}
        {barSeries(p, motion, lens)}
        {p.target && (cut ? labelledTargetLine : targetLine)(p.target, p.horizontal ? 'x' : 'y')}
      </RBarChart>
    </ResponsiveContainer>
  );
}

/** Rows in display order: as given, or largest first by the first series ("Unassigned" always last). */
function useSortedRows(props: BarChartProps, categoryKey: string) {
  const { data, sort = 'given', series } = props;
  const first = series[0]?.key ?? '';
  return useMemo(
    () => (sort === 'value' ? sortRows(data, { key: first }, categoryKey, '') : [...data]),
    [data, sort, first, categoryKey],
  );
}

/** 176 px label column from 480 px of plot up, 120 px below (phones). */
const labelWidthFor = (width: number) => (width >= 480 ? 176 : 120);

/** Legend entries; the emphasis form lists the two bar colours (above / within target) instead of the series. */
function legendItems(props: BarChartProps) {
  const { emphasis, target, series } = props;
  if (!emphasis || !target) return legendOf(series, target);
  if (isCut(props)) return legendOf(series.slice(1));
  return [
    { label: emphasis.aboveLabel ?? 'Above target', color: emphasis.above },
    { label: emphasis.belowLabel ?? 'Within target', color: emphasis.below },
    { label: target.label, dashed: true },
  ];
}

/** Grouped or stacked bars, vertical or horizontal, with an optional target line and emphasis colours. */
export function BarChart(props: BarChartProps) {
  const { series, target, categoryKey = 'label', valueFormatter = plainNumber } = props;
  const { horizontal, limit = 12 } = props;
  const [expanded, setExpanded] = useState(false);
  const [box, width] = useElementWidth<HTMLDivElement>();
  const rows = useSortedRows(props, categoryKey);
  const shown = horizontal && !expanded ? rows.slice(0, limit) : rows;
  const height = props.height ?? (horizontal ? Math.max(200, shown.length * (BAR + 16) + 48) : 280);
  const categoryLabel = props.categoryLabel ?? 'Category';
  const table = tableOf(rows, series, categoryKey, categoryLabel, valueFormatter);
  return (
    <ChartContainer
      {...{ title: props.title, description: props.description, loading: props.loading }}
      {...{ refetching: props.refetching, actions: props.actions, className: props.className }}
      {...{ height, table }}
      {...{ maxHeight: props.maxHeight, compact: props.compact, center: props.center }}
      empty={props.data.length === 0}
      legend={series.length > 1 || (target && !isCut(props)) ? <ChartLegend items={legendItems(props)} /> : undefined}
      footer={
        horizontal &&
        rows.length > limit && (
          <ShowAll open={expanded} count={rows.length} onToggle={() => setExpanded((v) => !v)} />
        )
      }
    >
      <div ref={box} className="size-full">
        <BarPlot
          {...props}
          data={shown}
          categoryKey={categoryKey}
          valueFormatter={valueFormatter}
          labelWidth={labelWidthFor(width)}
        />
      </div>
    </ChartContainer>
  );
}
