import { ReferenceLine } from 'recharts';
import { NO_RATE } from '../lib/format';
import type { LegendItem } from './chart-legend';
import {
  axisStyle,
  targetStroke,
  type ChartSeries,
  type ChartTarget,
  type ValueFormatter,
} from './chart-theme';

export type ChartRow = Record<string, string | number | null>;

/** Series (and the target, drawn dashed) as legend entries. */
export function legendOf(series: readonly ChartSeries[], target?: ChartTarget): LegendItem[] {
  return [
    ...series.map((s) => ({
      label: s.label,
      color: s.color,
      code: s.code,
      description: s.description ?? s.label,
    })),
    ...(target ? [{ label: target.label, dashed: true }] : []),
  ];
}

/** The chart's numbers as table rows for the "Show as table" fallback. */
export function tableOf(
  data: readonly ChartRow[],
  series: readonly ChartSeries[],
  categoryKey: string,
  categoryLabel: string,
  format: ValueFormatter,
) {
  return {
    columns: [categoryLabel, ...series.map((s) => s.label)],
    rows: data.map((r) => [
      String(r[categoryKey] ?? ''),
      ...series.map((s) => (r[s.key] === null ? NO_RATE : format(Number(r[s.key] ?? 0)))),
    ]),
  };
}

/**
 * Dashed reference line for a target such as "Target 10%". Its text lives in the legend above the plot (never on the plot, where it collided with value labels). Returned as an element (not a wrapper
 * component) because recharts only picks up its own components as direct chart children.
 */
export function targetLine(target: ChartTarget, axis: 'x' | 'y') {
  return (
    <ReferenceLine
      {...(axis === 'x' ? { x: target.value } : { y: target.value })}
      stroke={targetStroke}
      strokeDasharray="6 4"
      strokeWidth={1.5}
    />
  );
}

export const plotMargin = { top: 8, right: 16, bottom: 0, left: 0 } as const;

/** Category labels stay on one line: longer ones are cut with an ellipsis (full text is in the tooltip and the table). */
export function truncateLabel(label: string, max: number): string {
  return label.length > max ? `${label.slice(0, Math.max(1, max - 1)).trimEnd()}…` : label;
}

/** Props for the category axis (labels). */
export const categoryAxis = (dataKey: string) => ({
  dataKey,
  type: 'category' as const,
  tick: axisStyle.tick,
  axisLine: axisStyle.line,
  tickLine: false,
});

/** Props for the numeric axis. */
export const valueAxis = (tickFormatter: ValueFormatter) => ({
  type: 'number' as const,
  tick: axisStyle.tick,
  axisLine: false,
  tickLine: false,
  tickFormatter,
});

const niceSteps = [1, 1.2, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10];

/** Rounds up to a round number (1, 1.2, 1.5, 2, 2.5, 3, 4, 5, 6, 8 x 10^n). */
export function niceCeil(value: number): number {
  if (!(value > 0)) return 1;
  const magnitude = 10 ** Math.floor(Math.log10(value));
  const step = niceSteps.find((s) => s * magnitude >= value - 1e-9) ?? 10;
  return step * magnitude;
}

/** Upper bound of the value axis. Without a target the chart's own scale is used (undefined). With a target it covers target and data, plus headroom for the label, on a round number. */
export const domainMax = (dataMax: number, target?: ChartTarget): number | undefined =>
  target
    ? niceCeil(Math.max(Number.isFinite(dataMax) ? dataMax : 0, target.value) * 1.1)
    : undefined;

/** Value-axis domain: from zero, and out to a round number past the target when there is one; otherwise recharts' automatic scale. */
export const valueDomain = (
  target?: ChartTarget,
): [number, 'auto' | ((dataMax: number) => number)] =>
  target ? [0, (dataMax: number) => domainMax(dataMax, target) ?? dataMax] : [0, 'auto'];
