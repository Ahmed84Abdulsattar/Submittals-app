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

type SortValue = string | number | null;

function sortValue(view: RowView, field: SortField): SortValue {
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

function compareValues(a: SortValue, b: SortValue, direction: 'asc' | 'desc'): number {
  // Empty values always go last, whichever direction.
  if (a === null && b === null) return 0;
  if (a === null) return 1;
  if (b === null) return -1;
  const result =
    typeof a === 'number' && typeof b === 'number' ? a - b : String(a).localeCompare(String(b));
  return direction === 'desc' ? -result : result;
}

/** Default order: Ref., then Rev., so the revisions of one submittal sit together; ties end on the id (stable pages). */
export function sortViews(views: readonly RowView[], sort: SortSpec | undefined): RowView[] {
  const field = sort?.field ?? 'submittalRef';
  const direction = sort?.direction ?? 'asc';
  return [...views].sort(
    (a, b) =>
      compareValues(sortValue(a, field), sortValue(b, field), direction) ||
      a.effective.row.submittalRef.localeCompare(b.effective.row.submittalRef) ||
      a.effective.row.rev - b.effective.row.rev ||
      a.stored.id.localeCompare(b.stored.id),
  );
}
