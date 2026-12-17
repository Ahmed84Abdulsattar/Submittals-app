/** Wording shared by the report screens (ADR-0004: strings live in the feature, not in JSX). */
export const projectMessages = {
  importLink: 'Import the engineering log',
  goToImport: 'Go to Import',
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
  rebuildingTitle: 'Being rebuilt for the unified templates (F3)',
  rebuildingDescription:
    'This screen is being rebuilt for the unified Shop Drawing and Material Submittal logs. It returns in step F3.',
} as const;
