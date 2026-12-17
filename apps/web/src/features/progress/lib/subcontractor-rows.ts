import type { SubcontractorKpis } from '@innovo/contracts';
import type { SortState } from '@innovo/ui';

const FIGURES = ['total', 'approved', 'underReview', 'reviseOrRejected', 'overdue', 'approvalRate'] as const;

/** A rate with no base (null) sorts below every real rate. */
function valueOf(row: SubcontractorKpis, columnId: string): string | number {
  const figure = FIGURES.find((f) => f === columnId);
  return figure === undefined ? row.name.toLowerCase() : (row[figure] ?? -1);
}

/** Sorting only reorders the rows of the frozen report; without a sort they keep its order. Ties keep the name order. */
export function sortSubcontractors(rows: readonly SubcontractorKpis[], sort: SortState | null): SubcontractorKpis[] {
  if (sort === null) return [...rows];
  const factor = sort.direction === 'asc' ? 1 : -1;
  return [...rows].sort((a, b) => {
    const x = valueOf(a, sort.columnId);
    const y = valueOf(b, sort.columnId);
    return x === y ? a.name.localeCompare(b.name) : (x < y ? -1 : 1) * factor;
  });
}
