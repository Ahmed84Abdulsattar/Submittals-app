import { LOCATION_NOT_SET } from '../codes';
import type { IsoDate } from '../dates';
import { hasLocations } from '../project';
import { listKey } from '../rules/classification';
import { subcontractorKey } from '../rules/subcontractor-key';
import type { DateRange, EvaluatedRow, KpiFilter } from './types';

/** Key of a free-text value for grouping and filters: trimmed, case-insensitive; blank -> the given placeholder. */
export function textKey(value: string | null, blank: string): string {
  return value === null || value.trim() === '' ? blank.toLowerCase() : listKey(value);
}

export function locationKey(value: string | null): string {
  return textKey(value, LOCATION_NOT_SET);
}

function inList(
  list: readonly string[] | undefined,
  key: string,
  keyOf: (value: string) => string = listKey,
): boolean {
  if (list === undefined || list.length === 0) return true;
  return list.some((v) => keyOf(v) === key);
}

type RangeFields = Pick<EvaluatedRow['row'], 'dateSubmitted' | 'plannedSubmissionDate'>;

/** The date a date range is compared with (D5): Date Submitted; without one (NS) Planned Submission Date; else none. */
export function rangeDateOf(row: RangeFields): IsoDate | null {
  return row.dateSubmitted ?? row.plannedSubmissionDate;
}

/**
 * Date-range rule D5 (docs/05 §10.5): a row matches on `rangeDateOf`; with neither date it is excluded while a range is
 * set. Bounds are inclusive; an open bound is ignored.
 */
export function matchesDateRange(row: RangeFields, range: DateRange | undefined): boolean {
  if (range === undefined || (range.from === null && range.to === null)) return true;
  const date = rangeDateOf(row);
  if (date === null) return false;
  return (range.from === null || date >= range.from) && (range.to === null || date <= range.to);
}

function matchesLocations(e: EvaluatedRow, filter: KpiFilter): boolean {
  const lists = [filter.location1, filter.location2, filter.location3];
  if (lists.every((l) => l === undefined || l.length === 0)) return true;
  if (!hasLocations(e.row.logType)) return false;
  const { location1, location2, location3 } = e.row;
  return (
    inList(filter.location1, locationKey(location1)) &&
    inList(filter.location2, locationKey(location2)) &&
    inList(filter.location3, locationKey(location3))
  );
}

/** Names or keys; a name that was merged into another one finds the whole subcontractor (ADR-0015 A2). */
function matchesSubcontractor(e: EvaluatedRow, wanted: readonly string[] | undefined): boolean {
  if (wanted === undefined || wanted.length === 0) return true;
  return wanted.some((name) => e.subcontractor.keys.includes(subcontractorKey(name)));
}

/** Dashboard filters (docs/05 §6) on an evaluated row. `withDates: false` ignores the date range (monthly progress). */
export function matchesFilter(e: EvaluatedRow, filter: KpiFilter, withDates = true): boolean {
  const c = e.classification;
  return (
    (filter.logTypes === undefined ||
      filter.logTypes.length === 0 ||
      filter.logTypes.includes(e.row.logType)) &&
    inList(filter.disciplines, listKey(c.discipline)) &&
    inList(filter.groups, listKey(c.group)) &&
    inList(filter.categories, listKey(c.category)) &&
    matchesSubcontractor(e, filter.subcontractors) &&
    matchesLocations(e, filter) &&
    (!withDates || matchesDateRange(e.row, filter.dateRange))
  );
}
