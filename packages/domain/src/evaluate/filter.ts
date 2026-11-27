import { LOCATION_NOT_SET, NO_SUBCONTRACTOR } from '../codes';
import type { IsoDate } from '../dates';
import { hasLocations } from '../project';
import { listKey } from '../rules/classification';
import type { DateRange, EvaluatedRow, KpiFilter } from './types';

/** Key of a free-text value for grouping and filters: trimmed, case-insensitive; blank -> the given placeholder. */
export function textKey(value: string | null, blank: string): string {
  return value === null || value.trim() === '' ? blank.toLowerCase() : listKey(value);
}

const NO_SUBCONTRACTOR_KEY = NO_SUBCONTRACTOR.toLowerCase();

/**
 * Identity of a subcontractor across rows and projects (D42, ADR-0015): Unicode NFKC, lower-case, every character that is
 * not a letter or digit removed (spaces, dots, dashes, "&", brackets…). Blank, or "(none)" itself -> "(none)".
 * "Al-Futtaim Carillion L.L.C." and "AL FUTTAIM CARILLION LLC" give the same key. Idempotent: a key maps to itself.
 */
export function subcontractorKey(value: string | null): string {
  if (value === null || value.trim().toLowerCase() === NO_SUBCONTRACTOR_KEY) {
    return NO_SUBCONTRACTOR_KEY;
  }
  const key = value
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, '');
  return key === '' ? NO_SUBCONTRACTOR_KEY : key;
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

/**
 * Date-range rule D5 (docs/05 §10.5): a row matches on Date Submitted; without one (NS) on Planned Submission Date;
 * with neither date it is excluded while a range is set. Bounds are inclusive; an open bound is ignored.
 */
export function matchesDateRange(
  row: Pick<EvaluatedRow['row'], 'dateSubmitted' | 'plannedSubmissionDate'>,
  range: DateRange | undefined,
): boolean {
  if (range === undefined || (range.from === null && range.to === null)) return true;
  const date: IsoDate | null = row.dateSubmitted ?? row.plannedSubmissionDate;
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
    inList(filter.subcontractors, subcontractorKey(e.row.subcontractor), subcontractorKey) &&
    matchesLocations(e, filter) &&
    (!withDates || matchesDateRange(e.row, filter.dateRange))
  );
}
