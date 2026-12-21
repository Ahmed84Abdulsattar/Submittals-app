import { SUBMITTAL_SORT_FIELDS } from '@innovo/contracts';
import type { SortState } from '@innovo/ui';

type SortField = (typeof SUBMITTAL_SORT_FIELDS)[number];

export interface SubmittalSort {
  field: SortField;
  direction: SortState['direction'];
}

function isSortField(value: string): value is SortField {
  return (SUBMITTAL_SORT_FIELDS as readonly string[]).includes(value);
}

/** The table's sort as the API's sort; a column the API cannot sort by (or no sort) gives undefined. */
export function submittalSort(sort: SortState | null | undefined): SubmittalSort | undefined {
  return sort && isSortField(sort.columnId) ? { field: sort.columnId, direction: sort.direction } : undefined;
}
