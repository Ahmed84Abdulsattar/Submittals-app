import type { SubcontractorKpis } from '@innovo/contracts';
import type { SortState } from '@innovo/ui';

export const PAGE_SIZE_OPTIONS = [25, 50, 100] as const;

export interface ListView {
  search: string;
  sort: SortState | null;
  page: number;
  pageSize: number;
}

/** The question a Technical Manager asks here: who has the most to revise (docs/design/v2-direction.md 14.3). */
export const DEFAULT_SORT: SortState = { columnId: 'reviseOrRejected', direction: 'desc' };

export const initialView: ListView = { search: '', sort: DEFAULT_SORT, page: 1, pageSize: PAGE_SIZE_OPTIONS[0] };

export function hasFilters(view: ListView): boolean {
  return view.search.trim() !== '';
}

/** A subcontractor's figures as the API sent them; across projects (the directory) also how many projects they work on. */
export type LeagueRow = SubcontractorKpis & { projectCount?: number };

/** A league row: the API's figures as received, plus its place in the current order (1 = top). */
export interface RankedRow {
  rank: number;
  row: LeagueRow;
}

/** Case-insensitive match on the subcontractor name. */
export function filterRows<T extends { row: LeagueRow }>(rows: readonly T[], search: string): T[] {
  const needle = search.trim().toLowerCase();
  return rows.filter((r) => needle === '' || r.row.name.toLowerCase().includes(needle));
}

type NumericColumn = 'projectCount' | 'total' | 'approved' | 'underReview' | 'reviseOrRejected' | 'overdue' | 'approvalRate';

const NUMERIC: readonly string[] = ['projectCount', 'total', 'approved', 'underReview', 'reviseOrRejected', 'overdue', 'approvalRate'];

function isNumericColumn(columnId: string): columnId is NumericColumn {
  return NUMERIC.includes(columnId);
}

/** A rate with no base (null) sorts below every real rate. */
function sortValue(s: LeagueRow, columnId: string): string | number {
  if (isNumericColumn(columnId)) return s[columnId] ?? -1;
  return s.name.toLowerCase();
}

/** Sorting only reorders the rows the API returned; every figure is displayed as received. Ties keep the name order. */
export function sortRows<T extends LeagueRow>(rows: readonly T[], sort: SortState | null): T[] {
  if (!sort) return [...rows];
  const factor = sort.direction === 'asc' ? 1 : -1;
  return [...rows].sort((a, b) => {
    const x = sortValue(a, sort.columnId);
    const y = sortValue(b, sort.columnId);
    if (x === y) return a.name.localeCompare(b.name);
    return (x < y ? -1 : 1) * factor;
  });
}

/**
 * The league: every row ranked in the current order, then narrowed by the search, so a searched row keeps its real
 * place in the league (the rank column rolls to the new place when the order or the page filters change).
 */
export function leagueOf(rows: readonly LeagueRow[], view: ListView): RankedRow[] {
  const ranked = sortRows(rows, view.sort).map((row, index) => ({ rank: index + 1, row }));
  return filterRows(ranked, view.search);
}

/** The rows of the current page; the page number is clamped to the last page. */
export function pageOf<T>(rows: readonly T[], page: number, pageSize: number): T[] {
  const last = Math.max(1, Math.ceil(rows.length / pageSize));
  const start = (Math.min(page, last) - 1) * pageSize;
  return rows.slice(start, start + pageSize);
}
