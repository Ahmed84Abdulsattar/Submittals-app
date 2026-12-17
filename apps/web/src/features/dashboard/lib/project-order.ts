import type { KpiSummary } from '@innovo/contracts';
import type { SortState } from '@innovo/ui';

export type ProjectRow = KpiSummary['byProject'][number];

/** The projects that need attention lead the list: the most overdue first. */
export const DEFAULT_SORT: SortState = { columnId: 'overdue', direction: 'desc' };

const RATES = ['approved', 'underReview', 'reviseOrRejected', 'overdue'] as const;

/** What a column is ordered by: the percentage it leads with, then its count. A rate with no base (null) is below every real one. */
function valuesOf(row: ProjectRow, columnId: string): readonly number[] {
  if (columnId === 'total') return [row.tiles.total];
  const rate = RATES.find((id) => id === columnId);
  return rate === undefined ? [] : [row.tiles[rate].rate ?? -1, row.tiles[rate].count];
}

/** Sorting only reorders the rows the API returned; every figure is shown as received. Ties keep the name order. */
export function sortProjects(rows: readonly ProjectRow[], sort: SortState): ProjectRow[] {
  const factor = sort.direction === 'asc' ? 1 : -1;
  return [...rows].sort((a, b) => {
    const others = valuesOf(b, sort.columnId);
    const difference = valuesOf(a, sort.columnId).map((v, i) => v - (others[i] ?? 0)).find((d) => d !== 0);
    if (difference !== undefined) return difference * factor;
    return a.name.localeCompare(b.name) * (sort.columnId === 'project' ? factor : 1);
  });
}

/** The table's "no sort" step goes back to the default order; on the Overdue column itself it turns the order round. */
export function nextSort(current: SortState, asked: SortState | null): SortState {
  if (asked !== null) return asked;
  return current.columnId === DEFAULT_SORT.columnId ? { ...DEFAULT_SORT, direction: 'asc' } : DEFAULT_SORT;
}
