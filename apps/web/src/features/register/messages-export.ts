/** Wording of the export button and dialog (ADR-0004): one project per file, the whole project or whole months. */
export const exportMessages = {
  button: 'Export to Excel',
  short: 'Export',
  failedTitle: 'Export failed',
  failedDescription: 'The file could not be created. Try again.',
  title: 'Export to Excel',
  correctionsTitle: 'Export corrections',
  description: 'One project per file.',
  project: 'Project',
  chooseProject: 'Choose a project to export.',
  log: 'Log',
  /** The corrections list in view (tab). */
  list: 'List',
  period: 'Period',
  periods: { whole: 'Whole project', months: 'Months' },
  from: 'From',
  to: 'To',
  filtersApply: (list: string) => `Current filters apply: ${list}`,
  noFilters: 'No filters',
  dayFilterIgnored: 'The Date submitted filter does not apply: the months chosen here do.',
  submit: 'Export',
  cancel: 'Cancel',
} as const;
