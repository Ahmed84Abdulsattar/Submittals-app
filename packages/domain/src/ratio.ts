import type { Rate } from './kpi/types';

/**
 * Share of `part` in `whole` as an unrounded fraction between 0 and 1. A zero base gives `null`: the UI shows "–",
 * never 0 % or 100 % (docs/05 §10.9). Basis for every KPI percentage.
 */
export function ratio(part: number, whole: number): Rate {
  if (whole === 0) return null;
  return part / whole;
}
