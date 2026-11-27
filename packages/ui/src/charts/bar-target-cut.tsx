import { Bar, Rectangle, ReferenceLine, type BarShapeProps } from 'recharts';
import { inLens } from '../lib/status-lens';
import type { ChartRow } from './chart-parts';
import {
  axisStyle,
  chartColor,
  surfaceStroke,
  targetStroke,
  type ChartColorKey,
  type ChartMotion,
  type ChartSeries,
  type ChartTarget,
} from './chart-theme';

/**
 * Target cut (v2-direction section 14.4.5, round 2): each bar of the emphasised series is split at the target. The
 * part up to the target keeps its normal colour, the part beyond it takes the rejected colour, and the labelled
 * dashed target line stays. The two parts are stacked bars separated by the 2 px surface gap, so the cut reads as
 * one bar crossing a line; the tooltip and the table still show the whole value.
 */
export const CUT_BELOW = '__cutBelow';
export const CUT_ABOVE = '__cutAbove';

/** Adds the two parts of `key` to every row: below = min(v, target), above = max(0, v − target). Null stays null. */
export function cutRows(rows: readonly ChartRow[], key: string, target: number): ChartRow[] {
  return rows.map((row) => {
    const raw = row[key];
    if (raw === null || raw === undefined) return { ...row, [CUT_BELOW]: null, [CUT_ABOVE]: null };
    const v = Number(raw);
    return { ...row, [CUT_BELOW]: Math.min(v, target), [CUT_ABOVE]: Math.max(0, v - target) };
  });
}

type Radius = [number, number, number, number];

/** Rounded end on the outer part only: the below part is square where the above part continues it. */
export function cutRadius(row: ChartRow, horizontal: boolean): { below: Radius; above: Radius } {
  const end: Radius = horizontal ? [0, 6, 6, 0] : [6, 6, 0, 0];
  const continues = Number(row[CUT_ABOVE] ?? 0) > 0;
  return { below: continues ? [0, 0, 0, 0] : end, above: end };
}

export interface CutSeriesInput {
  rows: readonly ChartRow[];
  series: ChartSeries;
  below: ChartColorKey;
  above: ChartColorKey;
  horizontal: boolean;
  barSize: number;
  motion: ChartMotion;
  lens: readonly string[] | null;
}

/** The two stacked bars of the cut series (returned as elements: recharts reads its own components as direct children). */
export function cutSeries(c: CutSeriesInput) {
  const opacity = c.series.code && !inLens(c.lens, c.series.code) ? 0.24 : 1;
  const common = { stackId: 'cut', stroke: surfaceStroke, strokeWidth: 2, barSize: c.barSize, opacity, ...c.motion };
  const shape = (part: 'below' | 'above') =>
    function CutPart(props: BarShapeProps) {
      return <Rectangle {...props} radius={cutRadius((props.payload ?? {}) as ChartRow, c.horizontal)[part]} />;
    };
  return [
    <Bar key={CUT_BELOW} dataKey={CUT_BELOW} name={c.series.label} fill={chartColor[c.below]} shape={shape('below')} {...common} />,
    <Bar
      key={CUT_ABOVE}
      dataKey={CUT_ABOVE}
      name={c.series.label}
      fill={chartColor[c.above]}
      tooltipType="none"
      shape={shape('above')}
      {...common}
    />,
  ];
}

/** The tooltip shows the whole value of a cut bar (not its part below the target). */
export function wholeValue(value: unknown, item: { dataKey?: unknown; payload?: ChartRow } | undefined, key: string): number {
  return item?.dataKey === CUT_BELOW && item.payload ? Number(item.payload[key] ?? 0) : Number(value);
}

/** Space above the plot for the target label in the cut form. */
export const CUT_MARGIN_TOP = 22;

/** The dashed target line with its label on the line's top end (the cut form has no legend row). */
export function labelledTargetLine(target: ChartTarget, axis: 'x' | 'y') {
  return (
    <ReferenceLine
      {...(axis === 'x' ? { x: target.value } : { y: target.value })}
      stroke={targetStroke}
      strokeDasharray="6 4"
      strokeWidth={1.5}
      label={{
        value: target.label,
        position: axis === 'x' ? 'top' : 'insideTopRight',
        fill: axisStyle.tick.fill,
        fontSize: axisStyle.tick.fontSize,
        fontWeight: 500,
      }}
    />
  );
}
