import type { DataCheckId, UpdateGroupId } from '@innovo/contracts';

const count = (n: number): string => n.toLocaleString('en-GB');
const plural = (n: number, one: string, many = `${one}s`): string => `${count(n)} ${n === 1 ? one : many}`;

const groups: Readonly<Record<UpdateGroupId, string>> = {
  APPROVED: 'Approved by the consultant',
  REJECTED: 'Returned to revise, or rejected',
  SUBMITTED: 'Sent to the consultant',
  NEWLY_OVERDUE: 'Became overdue',
  NEW: 'New in the log',
  PLAN_MOVED: 'Planned date changed',
  OTHER: 'Other details changed',
  REMOVED: 'No longer in the log',
};

/** What is wrong, and what to do about it in the Excel. */
const checks: Readonly<Record<DataCheckId, { title: string; fix: string }>> = {
  CODE_WITHOUT_RETURN_DATE: { title: 'Answered, but no Date Returned', fix: 'Fill in the Date Returned. Without it the review time and the monthly figures leave the row out.' },
  RETURN_DATE_WITHOUT_CODE: { title: 'Returned, but no consultant code', fix: 'Fill in the code. Until then the row counts as under review.' },
  CODE_WITHOUT_SUBMISSION_DATE: { title: 'Answered, but no Date Submitted', fix: 'Fill in the Date Submitted.' },
  NO_DATE_AT_ALL: { title: 'No planned, submitted or returned date', fix: 'Fill in the Planned Submission Date. Without any date the row is in the Total but has no status.' },
  RETURNED_BEFORE_SUBMITTED: { title: 'Returned before it was submitted', fix: 'Check the two dates.' },
  DUPLICATE_REF_REV: { title: 'Same reference and revision twice', fix: 'Correct the revision number, or delete the second row.' },
  UNKNOWN_STATUS: { title: 'Consultant code not known', fix: 'Use one of the codes of the Lists sheet.' },
  INVALID_REV: { title: 'Revision is not a number', fix: 'Write the revision as a whole number: 0, 1, 2.' },
  INVALID_DATE: { title: 'A date that cannot be read', fix: 'Type the date again as a date, not as text.' },
  FUTURE_DATE: { title: 'Submitted or returned in the future', fix: 'Check the date.' },
  OVERDUE_MISSING: { title: 'Overdue Days is empty', fix: 'Copy the formula of the row above into the cell, then save the file.' },
  FORMULA_ERROR: { title: 'A formula shows an error', fix: 'Copy the formula of the row above into the cell, then save the file.' },
  INVALID_NUMBER: { title: 'A number that cannot be read', fix: 'Type the number again, without letters.' },
  UNKNOWN_CATEGORY: { title: 'Category is not in the Lists sheet', fix: 'Pick the category from the list. Until then the row has no group.' },
  UNKNOWN_MATERIAL_ITEM: { title: 'Material item is not in the Lists sheet', fix: 'Pick the item from the list. Until then the row has no group.' },
  UNKNOWN_DISCIPLINE: { title: 'Discipline not known', fix: 'Use one of the disciplines of the Lists sheet.' },
  LOCATION_NOT_IN_LIST: { title: 'Location is not in the Lists sheet', fix: 'Pick the location from the list, or add it to the Lists sheet.' },
  VALUE_NOT_IN_LIST: { title: 'Value is not in the Lists sheet', fix: 'Pick the value from the list.' },
  VALUE_TRUNCATED: { title: 'Text too long, shortened here', fix: 'Shorten the text in the cell.' },
};

/** Wording of the Updates screen (ADR-0004). */
export const updatesMessages = {
  title: 'Updates',
  allProjects: 'All projects',
  noProjectTitle: 'No project to show',
  noProjectDescription: 'Updates appear here once a project has a log.',
  controls: 'Project, log and period',
  logType: 'Log',
  tabs: 'Updates',
  period: { label: 'Show', LATEST: 'Latest file', WEEK: '7 days', MONTH: '30 days' },
  changed: {
    tab: 'What changed',
    file: (name: string, at: string) => `Latest file with a change: ${name}, read ${at}.`,
    emptyLog: 'This log is empty.',
    emptyLogHint: 'Changes appear here after the first file.',
    empty: 'Nothing changed in this period.',
    emptyHint: 'Choose a longer period to see earlier changes.',
  },
  groups,
  /** One line per project while no project is chosen. */
  all: {
    caption: 'What changed per project',
    project: 'Project',
    listed: 'All changes',
    /** Short column names; the full ones head the lists of a project. */
    columns: {
      APPROVED: 'Approved',
      REJECTED: 'Revise / rejected',
      SUBMITTED: 'Sent',
      NEWLY_OVERDUE: 'Became overdue',
      NEW: 'New',
      PLAN_MOVED: 'Plan changed',
      OTHER: 'Other',
      REMOVED: 'Removed',
    } satisfies Record<UpdateGroupId, string>,
    search: 'Find a project',
    searchPlaceholder: 'Code or name',
    noMatch: 'No project with a change matches the search.',
    found: (n: number) => `${plural(n, 'project')} found`,
    quiet: (codes: readonly string[]) => `No change in this period: ${codes.join(', ')}.`,
    empty: 'Nothing changed in any project in this period.',
  },
  fix: {
    tab: 'To fix in the Excel',
    rows: (n: number, listed: number) =>
      `${plural(n, 'row has', 'rows have')} something to put right${listed > n ? ' (a row can be in more than one list)' : ''}. Correct it in the Excel; the lists get shorter when the new file is read.`,
    empty: 'No mistakes found in this log.',
    emptyHint: 'Every row has the dates and codes it needs.',
  },
  checks,
  kinds: { changed: 'Kind of change', fix: 'Kind of mistake' },
  count,
  search: {
    label: 'Search this list',
    placeholder: 'Ref., title or subcontractor',
    found: (found: number, n: number) => `${count(found)} of ${count(n)} match`,
    none: 'No row matches the search',
    noneHint: 'Try another part of the reference, title or subcontractor.',
  },
  columns: { reference: 'Submittal ref. no.', title: 'Title / description', subcontractor: 'Subcontractor', change: 'Change', excelRow: 'Excel row', file: 'File' },
  /** Read out between the old and the new status chip ("C, changed to, B"). */
  changedTo: 'changed to',
  overdueDays: (n: number) => `${plural(n, 'day')} overdue`,
  alike: {
    kind: 'Names that may be the same',
    title: 'Subcontractor names that may be the same',
    intro: 'They count as two subcontractors now, in every log of the project. Use one spelling in the Excel, or let an administrator count them as one.',
    rows: (n: number) => plural(n, 'row'),
    merge: 'Count as one',
    mergeFor: (name: string, like: string) => `Count as one: ${name} as ${like}`,
    dialogTitle: 'Count two names as one',
    dialogText: (name: string, like: string) => `Every submittal of "${name}" will count under "${like}", in all projects and logs. The Excel keeps its own text.`,
    reason: 'Reason',
    reasonDefault: 'Same firm, spelled differently in the log.',
    reasonRequired: 'Write a reason.',
    cancel: 'Cancel',
    confirm: 'Count as one',
    done: (name: string, like: string) => `${name} now counts as ${like}`,
    failed: 'The names could not be joined. Try again.',
  },
} as const;
