/** Wording of a subcontractor's page (D42, ADR-0004). */
export const profileMessages = {
  back: 'Subcontractors',
  overline: 'Subcontractor',
  cells: {
    projects: 'Projects',
    latest: 'Latest submittals',
    approvalRate: 'Approval rate',
    alsoWritten: 'Also written as',
  },
  projectLabel: (code: string, name: string) => `${code} ${name}`,
  scope: {
    allProjects: 'All projects',
    onProject: (name: string) => `On ${name}`,
  },
  projects: {
    title: 'By project',
    caption: 'Their figures per project',
    selectHint: 'Choose a project to see their figures and records on it.',
    columns: {
      project: 'Project',
      total: 'Total',
      approved: 'Approved',
      underReview: 'Under review',
      reviseOrRejected: 'Revise / rejected',
      overdue: 'Overdue',
      approvalRate: 'Approval rate',
    },
    empty: 'No submittals of this subcontractor in this log.',
  },
  progress: {
    title: (scope: string) => `Monthly progress · ${scope}`,
    description: 'Every revision, as the template counts it.',
  },
  records: {
    caption: (scope: string) => `Their submittals · ${scope}`,
  },
  notFound: {
    title: 'Subcontractor not found',
    description: 'No submittal in this log names this subcontractor. Try another log or go back to the list.',
  },
} as const;
