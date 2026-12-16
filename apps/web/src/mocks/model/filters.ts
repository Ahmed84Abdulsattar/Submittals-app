import {
  DEFAULT_PAGE_SIZE,
  type RevisionState,
  type SortDirection,
  type Submittal,
  type SubmittalFilters,
  type SubmittalSortField,
} from '@innovo/contracts';
import { isAhead, matchesFilter, type KpiFilter } from '@innovo/domain';
import type { RowView } from './rows';

/** Filter, sort and paginate of the mock lists. Pure functions; the handlers only wire them to HTTP. */

type Filters = Omit<SubmittalFilters, 'sort'>;

const present = <T>(list: readonly T[] | undefined): list is readonly T[] =>
  list !== undefined && list.length > 0;

/**
 * The dimension filters shared with the KPIs (the one log type, discipline, group, category, subcontractor, location, date
 * range). The register-only ones (status, revision state, overdue, q, retired, removed) are not part of it.
 */
export function kpiFilterOf(filters: Filters): KpiFilter {
  const range = filters.from !== undefined || filters.to !== undefined;
  return {
    logTypes: [filters.logType],
    disciplines: filters.discipline,
    groups: filters.group,
    categories: filters.category,
    subcontractors: filters.subcontractor,
    location1: filters.location1,
    location2: filters.location2,
    location3: filters.location3,
    ...(range ? { dateRange: { from: filters.from ?? null, to: filters.to ?? null } } : {}),
  };
}

function matchesText(view: RowView, needle: string): boolean {
  const row = view.effective.row;
  return [row.submittalRef, row.title, row.drawingTitle, row.drawingNo, row.materialItem].some(
    (value) => value?.toLowerCase().includes(needle) === true,
  );
}

/** Register predicate: the dimension filters plus status, revision state (default L), overdue, q, retired, removed. */
export function registerPredicate(filters: Filters): (view: RowView) => boolean {
  const kpiFilter = kpiFilterOf(filters);
  const states: readonly RevisionState[] = present(filters.revisionState)
    ? filters.revisionState
    : ['L'];
  const needle = filters.q?.trim().toLowerCase();
  return (view) => {
    const { stored, ev } = view;
    if (stored.removedAt !== null && filters.includeRemoved !== true) return false;
    if (stored.data.retired && filters.includeRetired !== true) return false;
    return (
      matchesFilter(ev, kpiFilter) &&
      states.includes(ev.revisionState) &&
      (!present(filters.status) || (ev.status !== null && filters.status.includes(ev.status))) &&
      (filters.overdue !== true || ev.overdueDays > 0) &&
      (filters.lateVsPlan !== true || ev.lateVsPlan) &&
      (filters.lookAhead === undefined || isAhead(ev.nextStep, filters.lookAhead)) &&
      (!needle || matchesText(view, needle))
    );
  };
}

type SortValue = string | number | null;

function compareValues(a: SortValue, b: SortValue, direction: SortDirection): number {
  // Empty values always go last, whichever direction.
  if (a === null && b === null) return 0;
  if (a === null) return 1;
  if (b === null) return -1;
  const result =
    typeof a === 'number' && typeof b === 'number' ? a - b : String(a).localeCompare(String(b));
  return direction === 'desc' ? -result : result;
}

function sortValue(submittal: Submittal, field: SubmittalSortField): SortValue {
  const value = (submittal as Record<string, unknown>)[field];
  return typeof value === 'string' || typeof value === 'number' ? value : null;
}

/** Default order: Ref., then Rev., so the revisions of one submittal sit together. */
export function sortSubmittals(
  rows: readonly Submittal[],
  sort: SubmittalFilters['sort'],
): Submittal[] {
  const field = sort?.field ?? 'submittalRef';
  const direction = sort?.direction ?? 'asc';
  return [...rows].sort(
    (a, b) =>
      compareValues(sortValue(a, field), sortValue(b, field), direction) ||
      a.submittalRef.localeCompare(b.submittalRef) ||
      a.rev - b.rev ||
      a.id.localeCompare(b.id),
  );
}

export interface PageSlice<T> {
  items: T[];
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
}

/** Slice of `rows` for 1-based `page`. A page past the end is empty, not an error. */
export function paginate<T>(
  rows: readonly T[],
  page = 1,
  pageSize = DEFAULT_PAGE_SIZE,
): PageSlice<T> {
  const start = (page - 1) * pageSize;
  return {
    items: rows.slice(start, start + pageSize),
    page,
    pageSize,
    total: rows.length,
    totalPages: Math.ceil(rows.length / pageSize),
  };
}
