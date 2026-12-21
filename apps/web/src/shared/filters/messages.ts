import type { LogType } from '@innovo/contracts';

/** Wording of the report filter bar (ADR-0004). */
export const filterMessages = {
  label: 'Filters',
  project: 'Project',
  allProjects: 'All projects',
  noProjects: 'No projects yet',
  projectLoading: 'Loading projects',
  projectPlaceholder: 'Type a project code or name',
  projectNoMatch: 'No project matches',
  projectCount: (n: number) => `${n} ${n === 1 ? 'project matches' : 'projects match'}`,
  pendingSuffix: '(pending)',
  logType: 'Log',
  /** The three logs, always viewed one at a time (D40, D41). */
  logTypes: { SD: 'Shop Drawings', MS: 'Materials', AB: 'As Built' },
  /** In a filter that is off. */
  noValues: 'None in this log',
  loadingValues: 'Loading…',
  /** The filter lists did not load (after the automatic retries). */
  optionsBusy: 'Filter lists are being prepared. Try again in a few seconds.',
  optionsFailed: 'Filter lists could not be loaded.',
  optionsRetry: 'Retry',
  discipline: 'Discipline',
  allDisciplines: 'All disciplines',
  group: 'Group',
  allGroups: 'All groups',
  category: 'Category',
  allCategories: 'All categories',
  subcontractor: 'Subcontractor',
  allSubcontractors: 'All subcontractors',
  location2: 'Location 2 (building / block)',
  allLocations: 'All locations',
  dateRange: 'Date submitted',
  rangeTo: 'to',
  from: 'Submitted from',
  to: 'Submitted to',
  plainFrom: 'From',
  plainTo: 'To',
  dateHint: 'Date submitted; not-submitted rows use the planned date.',
  anyDate: 'Any date',
  dateFrom: (from: string) => `From ${from}`,
  dateUntil: (to: string) => `Until ${to}`,
  dateDone: 'Done',
  dateReset: 'Any date',
  search: 'Search',
  searchPlaceholder: 'Search ref. or title',
  searchShortcut: 'Press / to search',
  clear: 'Clear filters',
  filtersLabel: 'Filters',
  active: (count: number) => `${count} ${count === 1 ? 'filter' : 'filters'} active`,
} as const;

/** "Shop Drawings", "Materials", "As Built": the name of a log wherever a screen shows it. */
export function logTypeLabel(logType: LogType): string {
  return filterMessages.logTypes[logType];
}
