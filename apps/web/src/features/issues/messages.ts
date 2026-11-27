/** Wording of the issues screen (UK English, ADR-0004). Components read from here; no inline strings in JSX. */
export const issuesMessages = {
  pageTitle: 'Issues',
  newIssue: 'New issue',
  tabsLabel: 'Issue sheets',
  tabs: { concern: 'Area of concern', impact: 'Impact log' },
  sheetLabels: { CONCERN: 'Areas of concern', IMPACT: 'Impact log' },

  table: {
    loadFailed: { title: 'Issues could not be loaded', message: 'Try again in a moment.' },
    searchLabel: (sheet: string) => `Search ${sheet}`,
    searchPlaceholder: 'Search by title',
    statusFilter: 'Status',
    allStatuses: 'All statuses',
    noMatch: 'No issues match these filters',
    clearFilters: 'Clear filters',
    emptyTitle: 'No issues yet',
    emptyHint: 'Issues are added here in the app.',
    columns: {
      title: 'Title',
      buildings: 'Buildings',
      status: 'Status',
      actionBy: 'Action by',
      targetDate: 'Target date',
      suggestion: 'Suggestion',
      letter: 'Letter',
      eiNo: 'EI No.',
      risk: 'Risk',
      activities: 'Affected activities',
      originator: 'Originator',
    },
  },

  drawer: {
    editImpact: 'Edit impact',
    editConcern: 'Edit area of concern',
    newImpact: 'New impact',
    newConcern: 'New area of concern',
    create: 'Create issue',
    save: 'Save changes',
    close: 'Close',
    readOnly: 'You can view this issue but not change it.',
    cancel: 'Cancel',
  },

  form: {
    fields: {
      title: 'Title',
      buildingCodes: 'Buildings',
      actionBy: 'Action by',
      targetDate: 'Target date',
      suggestion: 'Suggestion',
      issuedAt: 'Date issued',
      letterReference: 'Letter reference',
      eiNo: 'EI No.',
      risk: 'Risk',
      affectedActivities: 'Affected activities',
      originator: 'Originator',
    },
    buildingsHint: 'Building codes separated by commas, e.g. B1, B2.',
    startsOpen: 'A new issue starts as Open.',
  },

  /** D57: the status is a fixed list changed only by these two actions (the words of each status come from contracts). */
  status: {
    label: 'Status',
    close: 'Close issue',
    reopen: 'Reopen issue',
    closed: 'Issue closed',
    reopened: 'Issue reopened',
    failed: 'The status could not be changed. Please try again.',
  },

  editor: {
    titleRequired: 'Enter a title.',
    saveFailed: 'The issue could not be saved. Please try again.',
    nothingChanged: 'Nothing to save: you have not changed anything.',
    saved: 'Issue saved',
    created: 'Issue created',
    createFailed: 'The issue could not be created. Please try again.',
  },
} as const;
