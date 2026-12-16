import { hasLocations, subcontractorKey } from '@innovo/domain';
import type { RowView } from './row-model';

export interface FilterOptionValues {
  readonly subcontractors: string[];
  readonly location1: string[];
  readonly location2: string[];
  readonly location3: string[];
  readonly categories: string[];
  readonly groups: string[];
  readonly disciplines: string[];
}

const lowerCase = (text: string): string => text.toLowerCase();

/** Distinct values (equal when their keys are, first spelling kept), sorted. */
const unique = (values: readonly (string | null)[], keyOf: (text: string) => string = lowerCase): string[] => {
  const seen = new Map<string, string>();
  for (const value of values) {
    const text = value?.trim();
    if (text && !seen.has(keyOf(text))) seen.set(keyOf(text), text);
  }
  return [...seen.values()].sort((a, b) => a.localeCompare(b));
};

const NONE_KEY = subcontractorKey(null);

/**
 * The distinct EFFECTIVE values present in the live rows (corrections applied; not removed, not retired); the location
 * lists come from Shop Drawing template rows only (SD, AB). Subcontractor spellings with the same `subcontractorKey` are
 * one option (D42).
 */
export function filterOptionsOf(views: readonly RowView[]): FilterOptionValues {
  const live = views.filter((v) => v.stored.removedAt === null && v.stored.retiredAt === null);
  const sd = live.filter((v) => hasLocations(v.effective.row.logType)).map((v) => v.effective.row);
  return {
    subcontractors: unique(live.map((v) => v.ev.subcontractor.mergedName ?? v.effective.row.subcontractor), subcontractorKey).filter(
      (s) => subcontractorKey(s) !== NONE_KEY,
    ),
    location1: unique(sd.map((r) => r.location1)),
    location2: unique(sd.map((r) => r.location2)),
    location3: unique(sd.map((r) => r.location3)),
    categories: unique(live.map((v) => v.ev.classification.category)),
    groups: unique(live.map((v) => v.ev.classification.group)),
    disciplines: unique(live.map((v) => v.ev.classification.discipline)),
  };
}
