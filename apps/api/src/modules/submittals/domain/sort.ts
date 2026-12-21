import { compareSortKeys, sortKeyOf } from '@innovo/domain';
import type { RowView } from './row-model';

/** The sortable columns of the register (contracts `SUBMITTAL_SORT_FIELDS`). */
export type SortField =
  | 'submittalRef'
  | 'rev'
  | 'logType'
  | 'discipline'
  | 'category'
  | 'group'
  | 'subcontractor'
  | 'status'
  | 'plannedSubmissionDate'
  | 'dateSubmitted'
  | 'dateReturned'
  | 'dueDate'
  | 'daysUnderReview'
  | 'overdueDays'
  | 'submissionDelayDays';

export interface SortSpec {
  readonly field: SortField;
  readonly direction: 'asc' | 'desc';
}

export type SortValue = string | number | null;

/** The value a row is sorted by for a field (the register index stores the text ones, ADR-0029). */
export function sortValue(view: RowView, field: SortField): SortValue {
  const { row } = view.effective;
  const { ev } = view;
  switch (field) {
    case 'submittalRef':
      return row.submittalRef;
    case 'rev':
      return row.rev;
    case 'logType':
      return row.logType;
    case 'discipline':
      return ev.classification.discipline;
    case 'category':
      return ev.classification.category;
    case 'group':
      return row.logType === 'MS' ? ev.classification.group : null;
    case 'subcontractor':
      return row.subcontractor;
    case 'status':
      return ev.status;
    case 'plannedSubmissionDate':
      return row.plannedSubmissionDate;
    case 'dateSubmitted':
      return row.dateSubmitted;
    case 'dateReturned':
      return row.dateReturned;
    case 'dueDate':
      return ev.dueDate;
    case 'daysUnderReview':
      return ev.daysUnderReview;
    case 'overdueDays':
      return ev.overdueDays;
    case 'submissionDelayDays':
      return ev.submissionDelay;
  }
}

/** Most sorted texts repeat (status, discipline, category, subcontractor): their keys are kept, at most this many. */
const SORT_KEY_MEMO_LIMIT = 50_000;
const sortKeys = new Map<string, string | null>();

/**
 * `sortKeyOf`, remembered per text: a pure function, so a remembered key is the key. Building a key folds the text several
 * times (NFKD, marks, case) and a register index build asks for six keys per row. Forgotten all at once at the limit.
 */
export function sortKeyMemo(text: string | null): string | null {
  if (text === null) return null;
  const known = sortKeys.get(text);
  if (known !== undefined) return known;
  const key = sortKeyOf(text);
  if (sortKeys.size >= SORT_KEY_MEMO_LIMIT) sortKeys.clear();
  sortKeys.set(text, key);
  return key;
}

/**
 * What a row is ordered by for a field (ADR-0029, R1): text as its `sortKeyOf` (null for an empty text, so it goes last
 * like a missing value), numbers as they are. The register index stores exactly these values.
 * Dates pass through `sortKeyOf` too while SQL orders the date column: the two agree only because every date here is a
 * well-formed ISO `YYYY-MM-DD` (digits and '-' keep their order). Do not feed another date format through this.
 */
export function orderValue(view: RowView, field: SortField): string | number | null {
  const value = sortValue(view, field);
  return typeof value === 'string' ? sortKeyMemo(value) : value;
}

type OrderValue = ReturnType<typeof orderValue>;

/** Empty values last in both directions; keys by code point (`compareSortKeys`), as `COLLATE "C"` in SQL. */
function compareOrder(a: OrderValue, b: OrderValue, direction: 'asc' | 'desc'): number {
  if (a === null && b === null) return 0;
  if (a === null) return 1;
  if (b === null) return -1;
  const result = typeof a === 'number' && typeof b === 'number' ? a - b : compareSortKeys(String(a), String(b));
  return direction === 'desc' ? -result : result;
}

interface Keyed {
  readonly view: RowView;
  readonly value: OrderValue;
  readonly ref: string | null;
}

/**
 * Default order: Ref., then Rev., so the revisions of one submittal sit together; ties end on the id (stable pages). The
 * keys are made once per row, then compared.
 */
export function sortViews(views: readonly RowView[], sort: SortSpec | undefined): RowView[] {
  const field = sort?.field ?? 'submittalRef';
  const direction = sort?.direction ?? 'asc';
  const keyed: Keyed[] = views.map((view) => ({
    view,
    value: orderValue(view, field),
    ref: sortKeyMemo(view.effective.row.submittalRef),
  }));
  return keyed
    .sort(
      (a, b) =>
        compareOrder(a.value, b.value, direction) ||
        compareOrder(a.ref, b.ref, 'asc') ||
        a.view.effective.row.rev - b.view.effective.row.rev ||
        compareSortKeys(a.view.stored.id, b.view.stored.id),
    )
    .map((k) => k.view);
}
