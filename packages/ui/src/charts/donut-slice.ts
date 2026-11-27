import type { ChartColorKey } from './chart-theme';

/** One slice of a DonutChart (own file so donut-chart and donut-ring share it without an import cycle). */
export interface DonutSlice {
  /** Full name: the table and the accessible name use it when there is no code. */
  label: string;
  value: number;
  color: ChartColorKey;
  /** Letters-only label ("A", "UR"): drawn outside the arc and as a chip in the list. */
  code?: string;
  /** Meaning of `code` (tooltip, accessible name, table). Project data. */
  description?: string;
  /** Share of the total as an unrounded fraction from the API (0.712): the list shows it first, the count second. */
  share?: number;
}
