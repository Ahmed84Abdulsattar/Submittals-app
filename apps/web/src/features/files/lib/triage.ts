import type { ReviewRow, ReviewRowPage } from '@innovo/contracts';
import { reviewMessages as m } from '../messages';

type Decision = 'ACCEPTED' | 'REJECTED';

/** The group a row belongs to: what is missing, in the order the importer listed it. */
export function groupOf(row: ReviewRow): { id: string; missing: string } {
  const missing = row.missing.join(', ');
  return { id: missing || '-', missing };
}

/** Rows not decided in this session yet, ordered by group (first appearance) so each group is one block. */
export function visibleRows(
  items: readonly ReviewRow[],
  hidden: ReadonlyMap<string, Decision>,
): ReviewRow[] {
  const left = items.filter((r) => !hidden.has(r.id));
  const order = [...new Set(left.map((r) => groupOf(r).id))];
  return [...left].sort((a, b) => order.indexOf(groupOf(a).id) - order.indexOf(groupOf(b).id));
}

/** "MAR!34" for the toast. */
export const rowLabel = (row: ReviewRow): string => m.rowTag(row.sheet, row.rowNumber);

/**
 * Tab counts with the decisions not sent yet: a hidden row still listed as PENDING by the server moves to its tab.
 * Once the server answers with the new decision the row is no longer PENDING and the server count is used as is.
 */
export function optimisticCounts(
  counts: ReviewRowPage['counts'],
  items: readonly ReviewRow[],
  hidden: ReadonlyMap<string, Decision>,
): ReviewRowPage['counts'] {
  const moved = items.filter((r) => r.decision === 'PENDING' && hidden.has(r.id));
  const accepted = moved.filter((r) => hidden.get(r.id) === 'ACCEPTED').length;
  const rejected = moved.length - accepted;
  return {
    pending: Math.max(0, counts.pending - moved.length),
    accepted: counts.accepted + accepted,
    rejected: counts.rejected + rejected,
  };
}
