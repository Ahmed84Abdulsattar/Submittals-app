import { useEffect, useState } from 'react';
import { canAnimate } from '../lib/motion';
import { statusColor, statusKeyOf } from '../status-map';
import { motionV4, type StatusCode } from '../tokens';

/**
 * Chart theme. The chart library (recharts) never sees a hex value: every colour is a CSS variable
 * from the tokens, so charts follow the light / dark theme and the brand palette in one place.
 * Status colours come from the one status map (status-map.ts): a letter has the same colour in every chart,
 * chip and badge, and survivors keep their colour when a filter removes a status.
 */
export type ChartColorKey =
  | StatusCode
  | 'approved'
  | 'rejected'
  | 'underReview'
  | 'notSubmitted'
  | 'information'
  | 'terminated'
  | 'shopDrawings'
  | 'material'
  | 'steel'
  | 'ocean'
  | 'teal'
  | 'periwinkle'
  | 'sand'
  | 'sky'
  | 'cream';

export const chartColor: Record<ChartColorKey, string> = {
  A: statusColor.A.mark,
  B: statusColor.B.mark,
  C: statusColor.C.mark,
  D: statusColor.D.mark,
  E: statusColor.E.mark,
  UR: statusColor.UR.mark,
  NS: statusColor.NS.mark,
  TR: statusColor.TR.mark,
  // Tone names (kept for existing callers) resolve to the same status colours.
  approved: statusColor.A.mark,
  rejected: statusColor.C.mark,
  underReview: statusColor.UR.mark,
  notSubmitted: statusColor.NS.mark,
  information: statusColor.E.mark,
  terminated: statusColor.TR.mark,
  // Non-status series: Shop Drawings = slate (white in dark), Material = sky. Never reuse a status colour here.
  shopDrawings: 'var(--series-primary)',
  material: 'var(--series-secondary)',
  steel: 'var(--color-steel)',
  ocean: 'var(--color-chart-ocean)',
  teal: 'var(--color-chart-teal)',
  periwinkle: 'var(--color-chart-periwinkle)',
  sand: 'var(--color-chart-sand)',
  sky: 'var(--color-sky)',
  cream: 'var(--color-chart-cream)',
};

/** Letter colour on a mark of this key; keys that are not statuses use the theme text colour. */
export const chartInk: Partial<Record<ChartColorKey, string>> = {
  A: statusColor.A.ink,
  B: statusColor.B.ink,
  C: statusColor.C.ink,
  D: statusColor.D.ink,
  E: statusColor.E.ink,
  UR: statusColor.UR.ink,
  NS: statusColor.NS.ink,
  TR: statusColor.TR.ink,
  approved: statusColor.A.ink,
  rejected: statusColor.C.ink,
  underReview: statusColor.UR.ink,
  notSubmitted: statusColor.NS.ink,
  information: statusColor.E.ink,
  terminated: statusColor.TR.ink,
};

const toneCode = {
  approved: 'A',
  rejected: 'C',
  underReview: 'UR',
  notSubmitted: 'NS',
  information: 'E',
  terminated: 'TR',
} as const satisfies Record<string, StatusCode>;

/** Edge colour for marks whose fill is below 3:1 on the card (B mint, NS gold). */
export const chartEdge = (key: ChartColorKey): string | undefined => {
  const code = statusKeyOf(key) ?? toneCode[key as keyof typeof toneCode];
  return code ? statusColor[code].edge : undefined;
};

/** Colour key for a status letter or bucket label ("B", "A·B"), or undefined when it is not in the palette. */
export function chartKeyOf(code: string): ChartColorKey | undefined {
  return statusKeyOf(code);
}

/**
 * Colour order for unnamed categories (e.g. disciplines). Neighbouring entries differ in lightness
 * so the chart still reads in greyscale; data labels / the table fallback carry the exact values.
 */
export const categoricalOrder: readonly ChartColorKey[] = [
  'shopDrawings',
  'ocean',
  'sand',
  'teal',
  'periwinkle',
  'sky',
  'cream',
];

export const axisStyle = {
  tick: { fill: 'var(--fg-muted)', fontSize: 12 },
  line: { stroke: 'var(--line)' },
} as const;

/** Solid hairline gridlines (never dashed). */
/** Gridlines are 1 px at 6 %, no axis lines. */
export const gridStroke = 'var(--grid-line)';
/** Target lines are the only dashed line in a chart. */
export const targetStroke = 'var(--fg)';
/** Surface colour used for the 2 px gaps between segments and the marker rings. */
export const surfaceStroke = 'var(--bg-card)';

export const tooltipStyle = {
  contentStyle: {
    background: 'var(--glass-tooltip)',
    WebkitBackdropFilter: 'var(--glass-filter-tooltip)',
    backdropFilter: 'var(--glass-filter-tooltip)',
    color: 'var(--fg)',
    border: '1px solid var(--glass-edge)',
    borderRadius: 12,
    boxShadow: 'var(--shadow-overlay)',
    fontSize: 13,
  },
  labelStyle: { color: 'var(--fg)', fontWeight: 600 },
  itemStyle: { color: 'var(--fg)' },
} as const;

/** Dash patterns so line series differ by more than colour (the target line stays the only dashed one in single-series charts). */
export const lineDashes = ['0', '6 3', '2 3'] as const;

export interface ChartSeries {
  /** Key of the value in each data row. */
  key: string;
  /** Legend / table label. */
  label: string;
  color: ChartColorKey;
  /** Letters-only label for legends and segments ("B", "A·B"). When set, the legend shows this chip, not `label`. */
  code?: string;
  /** Meaning of the code (tooltip, accessible name, table). Project data from the API. */
  description?: string;
  /** Key of the segment's count in each data row (percent bars: shown in the tooltip next to the %). */
  countKey?: string;
}

export interface ChartTarget {
  value: number;
  /** e.g. "Target 10%". */
  label: string;
}

export type ValueFormatter = (value: number) => string;

export const plainNumber: ValueFormatter = (v) => new Intl.NumberFormat('en-GB').format(v);

/**
 * Entry animation for a recharts series (bars grow, lines draw): 600 ms on first paint. Later data changes morph
 * the marks (recharts animates from the previous values), they do not replay the entrance. Off when the user
 * asks for reduced motion, so the chart paints in its final state. Spread onto Bar and Line.
 */
export type ChartMotion = {
  isAnimationActive: boolean;
  animationDuration: number;
  animationEasing: 'ease-out' | 'ease-in-out';
};

/**
 * Motion props for a recharts series (v4 section 14.4.5). First view: bars grow from the baseline in 700 ms, lines draw
 * in 900 ms (`kind="line"`), ease-out. After the first draw every data change morphs in 360 ms ease-in-out (the
 * --ease-move family) and the entrance never replays. Call it once per chart component and spread it onto Bar / Line.
 */
export function useChartMotion(kind: 'bar' | 'line' = 'bar'): ChartMotion {
  const first = kind === 'line' ? motionV4.drawLine : motionV4.draw;
  const [settled, setSettled] = useState(false);
  useEffect(() => {
    const timer = window.setTimeout(() => setSettled(true), first + 100);
    return () => window.clearTimeout(timer);
  }, [first]);
  return {
    isAnimationActive: canAnimate(),
    animationDuration: settled ? motionV4.morph : first,
    animationEasing: settled ? 'ease-in-out' : 'ease-out',
  };
}

export function chartMotion() {
  return {
    isAnimationActive: canAnimate(),
    animationDuration: 600,
    animationEasing: 'ease-out' as const,
  };
}
