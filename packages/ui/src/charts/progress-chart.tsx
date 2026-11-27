import { useId, type ReactElement, type ReactNode } from 'react';
import {
  Bar,
  BarChart as RBarChart,
  CartesianGrid,
  LineChart as RLineChart,
  Line,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { formatRate } from '../lib/format';
import { useElementWidth } from '../lib/use-element-width';
import { ChartContainer, type ChartContainerProps } from './chart-container';
import { ChartLegend } from './chart-legend';
import { tableOf, type ChartRow } from './chart-parts';
import {
  axisStyle,
  chartColor,
  useChartMotion,
  type ChartMotion,
  gridStroke,
  plainNumber,
  surfaceStroke,
  tooltipStyle,
  type ChartSeries,
  type ValueFormatter,
} from './chart-theme';

export interface ProgressChartProps extends Pick<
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
  /**
   * One row per month. Bar keys hold counts (submitted, approved: a month can approve more than it
   * submits); the line key holds the cumulative approval fraction from the API (null = zero base, a gap).
   */
  data: readonly ChartRow[];
  categoryKey?: string;
  categoryLabel?: string;
  /** Count series: grouped bars in the top panel (Submitted slate, Approved A). */
  bars: readonly ChartSeries[];
  /** Cumulative approval %: a line in the bottom panel (0 to 100 %), labelled at its last point. */
  line: ChartSeries;
  countFormatter?: ValueFormatter;
  rateFormatter?: ValueFormatter;
  /**
   * Replaces the chart's own month labels with an interactive axis (e.g. Progress: one 44 px radio per month). It is
   * rendered inside the card directly under the plot, inset to the plot's columns (48 px y-axis, 16 px end), outside
   * the plot image so its controls stay in the accessibility tree; the line panel then draws no tick labels. Lay it
   * out as `data.length` equal columns. Hidden while the card shows its table.
   */
  axis?: ReactNode;
}

interface PlotProps {
  /** Recharts tick interval: 0 shows every month; larger skips months so labels never run together on phones. */
  tickInterval: number;
  data: readonly ChartRow[];
  categoryKey: string;
  syncId: string;
  countFormatter: ValueFormatter;
  rateFormatter: ValueFormatter;
  /** An external axis replaces the month tick labels (the axis line stays). */
  externalAxis: boolean;
}

/** Identical margins and y-axis widths keep both panels on the same month axis. */
const MARGIN = { top: 8, right: 16, bottom: 0, left: 0 } as const;
const Y_WIDTH = 48;
const axisPercent: ValueFormatter = (v) => `${Math.round(v * 100)}%`;

function countBars(bars: readonly ChartSeries[], motion: ChartMotion) {
  return bars.map((s) => (
    <Bar
      key={s.key}
      dataKey={s.key}
      name={s.label}
      fill={chartColor[s.color]}
      stroke={surfaceStroke}
      strokeWidth={2}
      radius={[4, 4, 0, 0]}
      maxBarSize={20}
      {...motion}
    />
  ));
}

function CountsPanel(p: PlotProps & { bars: readonly ChartSeries[] }) {
  const motion = useChartMotion();
  return (
    <ResponsiveContainer width="100%" height="100%" minWidth={0} debounce={100}>
      <RBarChart
        data={[...p.data]}
        syncId={p.syncId}
        margin={MARGIN}
        accessibilityLayer={false}
        barGap={2}
      >
        <CartesianGrid stroke={gridStroke} vertical={false} />
        <XAxis
          dataKey={p.categoryKey}
          tick={false}
          axisLine={axisStyle.line}
          tickLine={false}
          height={1}
        />
        <YAxis
          width={Y_WIDTH}
          allowDecimals={false}
          tick={axisStyle.tick}
          axisLine={false}
          tickLine={false}
          tickFormatter={p.countFormatter}
        />
        <Tooltip
          {...tooltipStyle}
          cursor={{ fill: 'var(--bg-hover)' }}
          formatter={(v) => p.countFormatter(Number(v))}
        />
        {countBars(p.bars, motion)}
      </RBarChart>
    </ResponsiveContainer>
  );
}

interface EndLabelProps {
  x?: number | string;
  y?: number | string;
  index?: number;
  value?: unknown;
}

/** Label only the last point of the line, in the line's own text colour. */
function endLabel(last: number, format: ValueFormatter) {
  return function EndLabel({ x, y, index, value }: EndLabelProps): ReactElement {
    if (index !== last || typeof value !== 'number') return <g />;
    return (
      <text
        x={Number(x)}
        y={Number(y) - 10}
        textAnchor="end"
        fill="var(--fg)"
        fontSize={12}
        fontWeight={600}
      >
        {format(value)}
      </text>
    );
  };
}

function RatePanel({ line, ...p }: PlotProps & { line: ChartSeries }) {
  const motion = useChartMotion('line');
  const last = p.data.length - 1;
  return (
    <ResponsiveContainer width="100%" height="100%" minWidth={0} debounce={100}>
      <RLineChart data={[...p.data]} syncId={p.syncId} margin={MARGIN} accessibilityLayer={false}>
        <CartesianGrid stroke={gridStroke} vertical={false} />
        <XAxis
          dataKey={p.categoryKey}
          scale="band"
          tick={p.externalAxis ? false : axisStyle.tick}
          axisLine={axisStyle.line}
          tickLine={false}
          interval={p.tickInterval}
          height={p.externalAxis ? 10 : undefined}
        />
        <YAxis
          width={Y_WIDTH}
          domain={[0, 1]}
          ticks={[0, 0.25, 0.5, 0.75, 1]}
          tick={axisStyle.tick}
          axisLine={false}
          tickLine={false}
          tickFormatter={axisPercent}
        />
        <Tooltip {...tooltipStyle} formatter={(v) => p.rateFormatter(Number(v))} />
        <Line
          dataKey={line.key}
          name={line.label}
          stroke={chartColor[line.color]}
          strokeWidth={2}
          dot={{ r: 4, fill: chartColor[line.color], stroke: surfaceStroke, strokeWidth: 2 }}
          connectNulls={false}
          label={endLabel(last, p.rateFormatter)}
          {...motion}
        />
      </RLineChart>
    </ResponsiveContainer>
  );
}

function PanelTitle({ children }: { children: string }) {
  return <p className="m-0 text-xs font-medium text-fg-muted">{children}</p>;
}

/** Month labels need about 56 px each; below that, show every n-th month (never under 640 px with a crowded axis). */
export function monthInterval(width: number, months: number): number {
  if (width <= 0 || months <= 0) return 0;
  return Math.max(0, Math.ceil(months / Math.floor(width / 56)) - 1);
}

function legendEntry(s: ChartSeries) {
  return { label: s.label, color: s.color, code: s.code, description: s.description };
}

/** Table twin: every count, plus the cumulative rate with a dash for a zero base. */
function progressTable(
  p: ProgressChartProps,
  categoryKey: string,
  count: ValueFormatter,
  rate: ValueFormatter,
) {
  const table = tableOf(p.data, p.bars, categoryKey, p.categoryLabel ?? 'Month', count);
  const rates = p.data.map((r) =>
    r[p.line.key] === null ? '–' : rate(Number(r[p.line.key] ?? 0)),
  );
  return {
    columns: [...table.columns, p.line.label],
    rows: table.rows.map((row, i) => [...row, rates[i] ?? '–']),
  };
}

/** The external month axis, inset to the plot's columns: 48 px y-axis (ps-12) and the 16 px end margin (pe-4). */
function axisFooter(axis: ReactNode) {
  return axis === undefined ? undefined : <div className="ui-progress-axis ps-12 pe-4">{axis}</div>;
}

/**
 * Monthly progress as two stacked panels that share the month axis: counts on top (grouped bars: Submitted and
 * Approved), cumulative approval % below (one line, 0 to 100 %, labelled at its end). It replaces the dual-axis
 * chart, which invents a correlation between counts and a rate. The table twin has every number, "–" for a zero base.
 */
export function ProgressChart(props: ProgressChartProps) {
  const { data, bars, line, categoryKey = 'label', countFormatter = plainNumber } = props;
  const { rateFormatter = formatRate, height = 380 } = props;
  const syncId = `progress-${useId()}`;
  const [box, width] = useElementWidth<HTMLDivElement>();
  const tickInterval = monthInterval(width, data.length);
  const plot = { tickInterval, data, categoryKey, syncId, countFormatter, rateFormatter, externalAxis: props.axis !== undefined };
  const table = progressTable(props, categoryKey, countFormatter, rateFormatter);
  return (
    <ChartContainer
      {...{ title: props.title, description: props.description, loading: props.loading }}
      {...{
        refetching: props.refetching,
        actions: props.actions,
        className: props.className,
        height,
        maxHeight: props.maxHeight,
        compact: props.compact,
        center: props.center,
      }}
      table={table}
      empty={data.length === 0}
      footer={axisFooter(props.axis)}
      legend={
        <ChartLegend items={[...bars.map(legendEntry), { ...legendEntry(line), line: true }]} />
      }
    >
      <div ref={box} className="flex h-full flex-col gap-1">
        <PanelTitle>Submitted and approved per month</PanelTitle>
        <div className="min-h-0 flex-[11]">
          <CountsPanel {...plot} bars={bars} />
        </div>
        <PanelTitle>{line.label}</PanelTitle>
        <div className="min-h-0 flex-[9]">
          <RatePanel {...plot} line={line} />
        </div>
      </div>
    </ChartContainer>
  );
}
