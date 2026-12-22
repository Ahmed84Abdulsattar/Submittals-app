/** Wording shared by the report screens (ADR-0004: strings live in the feature, not in JSX). */
export const projectMessages = {
  goToImport: 'Go to Import and sync',
  /** A page of one project opened with All projects in the scope bar (Progress, Packages). */
  chooseProjectTitle: 'Choose a project',
  chooseProjectDescription: (what: string) => `Pick a project in the bar at the top of the page to see its ${what}.`,
  openProjectList: 'Open the project list',
  askAdministrator: 'Ask an administrator to upload a log.',
  rev: (n: number) => `Rev ${n}`,
  loading: 'Loading',
  loadFailedTitle: 'We could not load this screen',
  loadFailedMessage: 'Check your connection and try again. Your data has not changed.',
  /** Neutral wording of the review buckets. */
  categoryFallback: {
    APPROVED: 'Approved',
    REJECTED: 'Revise and resubmit',
    UNDER_REVIEW: 'Under review',
  },
  noStatus: 'No status',
} as const;
