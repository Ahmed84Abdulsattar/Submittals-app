import {
  CartesianGrid,
  Line,
  LineChart as RLineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { inLens, useStatusLens } from '../lib/status-lens';
import { ChartContainer, type ChartContainerProps } from './chart-container';
import { ChartLegend } from './chart-legend';
import {
  categoryAxis,
  legendOf,
  plotMargin,
  tableOf,
  targetLine,
  valueAxis,
  valueDomain,
  type ChartRow,
} from './chart-parts';
import {
  chartColor,
  gridStroke,
  surfaceStroke,
  lineDashes,
  plainNumber,
  tooltipStyle,
  type ChartSeries,
  type ChartTarget,
  type ValueFormatter,
  useChartMotion,
  type ChartMotion,
} from './chart-theme';

export interface LineChartProps extends Pick<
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
  /** Key of the x label in each row (default "label"), e.g. "Sep 2026". */
  categoryKey?: string;
  categoryLabel?: string;
  series: readonly ChartSeries[];
  /** Reference line, e.g. { value: 10, label: "Target 10%" }. */
  target?: ChartTarget;
  /** Fixed y range, e.g. [0, 100] for percentages. */
  yDomain?: readonly [number, number];
  valueFormatter?: ValueFormatter;
}

type PlotProps = Required<Pick<LineChartProps, 'categoryKey' | 'valueFormatter'>> &
  Pick<LineChartProps, 'data' | 'series' | 'target' | 'yDomain'>;

function lineSeries(series: readonly ChartSeries[], motion: ChartMotion, lens: readonly string[] | null) {
  return series.map((s, i) => (
    <Line
      key={s.key}
      dataKey={s.key}
      name={s.label}
      stroke={chartColor[s.color]}
      opacity={s.code && !inLens(lens, s.code) ? 0.24 : 1}
      strokeWidth={2}
      strokeDasharray={lineDashes[i % lineDashes.length]}
      dot={{ r: 4, fill: chartColor[s.color], stroke: surfaceStroke, strokeWidth: 2 }}
      {...motion}
    />
  ));
}

function LinePlot({ data, series, target, yDomain, categoryKey, valueFormatter }: PlotProps) {
  const motion = useChartMotion('line');
  const lens = useStatusLens()?.lens ?? null;
  return (
    <ResponsiveContainer width="100%" height="100%" minWidth={0} debounce={100}>
      <RLineChart data={[...data]} accessibilityLayer={false} margin={plotMargin}>
        <CartesianGrid stroke={gridStroke} vertical={false} />
        <XAxis {...categoryAxis(categoryKey)} />
        <YAxis
          {...valueAxis(valueFormatter)}
          width={48}
          domain={
            yDomain
              ? [yDomain[0], Math.max(yDomain[1], target?.value ?? yDomain[1])]
              : valueDomain(target)
          }
        />
        <Tooltip {...tooltipStyle} formatter={(v) => valueFormatter(Number(v))} />
        {lineSeries(series, motion, lens)}
        {target && targetLine(target, 'y')}
      </RLineChart>
    </ResponsiveContainer>
  );
}

/** Trend lines over time. Series differ by colour and dash pattern. */
export function LineChart(props: LineChartProps) {
  const { data, series, target, categoryKey = 'label', valueFormatter = plainNumber } = props;
  const { title, description, loading, refetching, actions, className, height } = props;
  const table = tableOf(data, series, categoryKey, props.categoryLabel ?? 'Period', valueFormatter);

  return (
    <ChartContainer
      {...{ title, description, loading, refetching, actions, className, height, table }}
      {...{ maxHeight: props.maxHeight, compact: props.compact, center: props.center }}
      empty={data.length === 0}
      legend={<ChartLegend items={legendOf(series, target)} />}
    >
      <LinePlot {...props} categoryKey={categoryKey} valueFormatter={valueFormatter} />
    </ChartContainer>
  );
}
