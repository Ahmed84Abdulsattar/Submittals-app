import type { RevisionState, SubmittalFilters } from '@innovo/contracts';
import { REVISION_STATES } from '@innovo/contracts';

export type FilterPatch = Partial<Omit<SubmittalFilters, 'sort'>>;

/** A select shows one value; a URL that lists several values shows none selected. */
export function single<T extends string>(list: readonly T[] | undefined): string {
  return list?.length === 1 ? (list[0] ?? '') : '';
}

export const pick = (value: string): string[] | undefined => (value ? [value] : undefined);

/** Value of the revision-state select: "" = the server default (latest only), "ALL" = every revision. */
export const ALL_REVISIONS = 'ALL';

export function revisionSelectValue(list: readonly RevisionState[] | undefined): string {
  if (!list || list.length === 0) return '';
  return list.length === REVISION_STATES.length ? ALL_REVISIONS : single(list);
}

export function revisionFilter(value: string): RevisionState[] | undefined {
  if (value === ALL_REVISIONS) return [...REVISION_STATES];
  return REVISION_STATES.find((state) => state === value) ? [value as RevisionState] : undefined;
}

/** The toggles of the "Show" group, in display order, keyed by the filter they set. */
export const TOGGLE_KEYS = ['overdue', 'lateVsPlan', 'rejectedTwice', 'includeRetired', 'includeRemoved'] as const;
export type ToggleKey = (typeof TOGGLE_KEYS)[number];

export function activeToggles(filters: Pick<SubmittalFilters, ToggleKey>): ToggleKey[] {
  return TOGGLE_KEYS.filter((key) => filters[key] === true);
}

export function togglePatch(next: readonly string[]): FilterPatch {
  return Object.fromEntries(TOGGLE_KEYS.map((key) => [key, next.includes(key) ? true : undefined]));
}
