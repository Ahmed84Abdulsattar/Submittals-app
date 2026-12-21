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

type OptionList = keyof FilterOptionValues;

const LISTS: readonly OptionList[] = ['subcontractors', 'location1', 'location2', 'location3', 'categories', 'groups', 'disciplines'];

const lowerCase = (text: string): string => text.toLowerCase();

/** How two values of a list are the same option: subcontractor names by `subcontractorKey` (D42), the rest by case. */
const keyOfList = (list: OptionList): ((text: string) => string) =>
  list === 'subcontractors' ? subcontractorKey : lowerCase;

/** Distinct values (equal when their keys are), trimmed, the first spelling kept, in the order they first appear. */
function distinct(values: readonly (string | null)[], keyOf: (text: string) => string): string[] {
  const seen = new Map<string, string>();
  for (const value of values) {
    const text = value?.trim();
    if (text && !seen.has(keyOf(text))) seen.set(keyOf(text), text);
  }
  return [...seen.values()];
}

const NONE_KEY = subcontractorKey(null);

/**
 * The option values of some rows, NOT yet sorted: per list the distinct trimmed EFFECTIVE values of the live rows (not
 * removed, not retired) in the order they first appear. The location lists come from Shop Drawing template rows only
 * (SD, AB). What the register index keeps per log (ADR-0029 section 5).
 */
export function optionValuesOf(views: readonly RowView[]): FilterOptionValues {
  const live = views.filter((v) => v.stored.removedAt === null && v.stored.retiredAt === null);
  const sd = live.filter((v) => hasLocations(v.effective.row.logType)).map((v) => v.effective.row);
  const lists: Record<OptionList, readonly (string | null)[]> = {
    subcontractors: live.map((v) => v.ev.subcontractor.mergedName ?? v.effective.row.subcontractor),
    location1: sd.map((r) => r.location1),
    location2: sd.map((r) => r.location2),
    location3: sd.map((r) => r.location3),
    categories: live.map((v) => v.ev.classification.category),
    groups: live.map((v) => v.ev.classification.group),
    disciplines: live.map((v) => v.ev.classification.discipline),
  };
  return listsOf((list) => distinct(lists[list], keyOfList(list)));
}

/**
 * The options of several logs from their `optionValuesOf`, in the order given: one value per key (the first spelling
 * met), sorted in the 'en' order; no "(none)" subcontractor.
 */
export function mergeOptionValues(parts: readonly FilterOptionValues[]): FilterOptionValues {
  return listsOf((list) => {
    const values = distinct(parts.flatMap((p) => p[list]), keyOfList(list)).sort((a, b) => a.localeCompare(b, 'en'));
    return list === 'subcontractors' ? values.filter((s) => subcontractorKey(s) !== NONE_KEY) : values;
  });
}

function listsOf(valuesOf: (list: OptionList) => string[]): FilterOptionValues {
  const entries = LISTS.map((list) => [list, valuesOf(list)] as const);
  return Object.fromEntries(entries) as Record<OptionList, string[]>;
}

/** The distinct effective values present in the live rows; subcontractor spellings with the same key are one option (D42). */
export function filterOptionsOf(views: readonly RowView[]): FilterOptionValues {
  return mergeOptionValues([optionValuesOf(views)]);
}
