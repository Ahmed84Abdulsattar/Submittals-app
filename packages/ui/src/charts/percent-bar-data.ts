import { NO_RATE, formatCount } from '../lib/format';
import type { ChartRow } from './chart-parts';
import type { ChartSeries, ValueFormatter } from './chart-theme';

/** How the rows are ordered (docs/design/v2-direction.md 3.5). "Unassigned" always goes last. */
export type PercentBarSort =
  | 'given'
  | 'total'
  | {
      /** Series key: rows with the largest share of it first (rejection chart: the Revise / rejected share). */ key: string;
    };

export interface PercentSegment {
  series: ChartSeries;
  /** Unrounded fraction from the API. */
  fraction: number;
  /** The segment's count when the row carries it (series.countKey); never computed here. */
  count?: number;
}

const num = (value: string | number | null | undefined): number | undefined =>
  typeof value === 'number' && Number.isFinite(value) ? value : undefined;

/** Segments of one bar in series order; zero, empty and null shares draw nothing. */
export function segmentsOf(row: ChartRow, series: readonly ChartSeries[]): PercentSegment[] {
  const out: PercentSegment[] = [];
  for (const s of series) {
    const fraction = num(row[s.key]);
    if (fraction === undefined || fraction <= 0) continue;
    out.push({ series: s, fraction, count: s.countKey ? num(row[s.countKey]) : undefined });
  }
  return out;
}

const isLast = (label: string, unassigned: string) => label === unassigned || label === '?';

/** Returns the rows in display order without touching the input. */
export function sortRows(
  data: readonly ChartRow[],
  sort: PercentBarSort,
  categoryKey: string,
  totalKey: string,
  unassigned = 'Unassigned',
): ChartRow[] {
  const rank = (r: ChartRow): number =>
    sort === 'given' ? 0 : (num(sort === 'total' ? r[totalKey] : r[sort.key]) ?? -1);
  const label = (r: ChartRow) => String(r[categoryKey] ?? '');
  return data
    .map((row, i) => ({ row, i }))
    .sort((a, b) => {
      const lastDiff =
        Number(isLast(label(a.row), unassigned)) - Number(isLast(label(b.row), unassigned));
      return lastDiff || rank(b.row) - rank(a.row) || a.i - b.i;
    })
    .map((x) => x.row);
}

/** Column heading of a series in the table twin: the code and its meaning, not the letters alone. */
export const seriesHeading = (s: ChartSeries): string =>
  s.code ? `${s.code} ${s.description ?? s.label}` : s.label;

export function tableOfShares(args: {
  rows: readonly ChartRow[];
  series: readonly ChartSeries[];
  categoryKey: string;
  categoryLabel: string;
  totalKey: string;
  totalLabel: string;
  format: ValueFormatter;
}) {
  const { rows, series, categoryKey, totalKey } = args;
  return {
    columns: [args.categoryLabel, ...series.map(seriesHeading), args.totalLabel],
    rows: rows.map((r) => [
      String(r[categoryKey] ?? ''),
      ...series.map((s) =>
        num(r[s.key]) === undefined ? NO_RATE : args.format(num(r[s.key]) ?? 0),
      ),
      formatCount(num(r[totalKey]) ?? 0),
    ]),
  };
}
