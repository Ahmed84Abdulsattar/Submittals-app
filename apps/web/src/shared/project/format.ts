/** Display formatting only. The numbers themselves always come from the API (never recomputed in the UI). */
const countFormat = new Intl.NumberFormat('en-GB');
const percentFormat = new Intl.NumberFormat('en-GB', { style: 'percent', maximumFractionDigits: 1 });

export function formatCount(value: number): string {
  return countFormat.format(value);
}

/** Formats a 0-1 fraction, e.g. 0.9522 becomes "95.2%". */
export function formatPercent(fraction: number): string {
  return percentFormat.format(fraction);
}
