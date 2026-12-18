/** Wording shared by the report screens (ADR-0004: strings live in the feature, not in JSX). */
export const projectMessages = {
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
} as const;
