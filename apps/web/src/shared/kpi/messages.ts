/** Wording of the summary tiles (ADR-0004). */
export const kpiMessages = {
  label: 'Key figures',
  total: 'Total',
  totalCaption: 'Latest revisions in the logs',
  underReviewLabel: 'Under review',
  /** The ledger's C + D label: one line at 13 px, never truncated (v4 14.3). */
  reviseOrRejected: 'Revise / rejected',
  underReviewCaption: 'Submitted, no code yet',
  overdue: 'Overdue',
  overdueCaption: 'Of submittals with the consultant',
  overdueSaved: (savedAt: string) => `Excel saved ${savedAt}`,
  lateVsPlan: 'Late vs plan',
  lateVsPlanCaption: 'Of submittals not yet submitted',
  progressTitle: 'Monthly progress',
  progressDescription: 'Submittals sent and approved each month (every revision), with the cumulative approval rate.',
  month: 'Month',
  submitted: 'Submitted',
  approved: 'Approved',
  cumulativeApproval: 'Cumulative approval',
  /** The buckets of the 100 % bars, and the name of a row the Lists do not know. */
  buckets: {
    approved: 'Approved and approved as noted',
    rejected: 'Revise and resubmit, rejected',
    underReview: 'Under review',
    notSubmitted: 'Not submitted',
    other: 'For information, terminated',
    unassigned: 'Unassigned',
  },
  excelSaved: (savedAt: string) => `Excel ${savedAt}`,
  /** "1,695 latest submittals": the base of every summary figure (Total is not a tile, v4 14.3). */
  latestSubmittals: (count: string) => `${count} latest submittals`,
  timeZone: 'Times in UTC',
  /** A figure without a base says why instead of "0 of 0" (v4 14.3). */
  noBase: {
    any: 'No submittals',
    overdue: 'No open submittals',
    lateVsPlan: 'Nothing left to submit',
  },
  /** The light ledger of a closed month: its figures are frozen (ADR-0010). */
  frozen: 'Frozen at month end',
  howCounted: 'How is this counted?',
  howCountedOf: (label: string) => `How is ${label} counted?`,
  openInRegister: 'Open these in the register',
  openFigure: (label: string) => `Open ${label} in the register`,
  /** The letters of a ledger figure as the status lens control: hover highlights, click pins. */
  /** Starts with the visible letters (WCAG 2.5.3): "A B, highlight on this page". */
  lensOf: (codes: string) => `${codes}, highlight on this page`,
  trendLabel: (from: string, to: string) => `Cumulative approval, last 12 months: ${from} to ${to}`,
  trendEmpty: 'Cumulative approval: no months yet',
  /** The rules in plain words, from docs/05 section 10.9 and D37. Only latest revisions (L) count. */
  help: {
    approved:
      'Approved = A + B, out of all latest revisions, including not submitted (NS) and E. Superseded (S) and terminated (X) revisions are not counted.',
    underReview:
      'Under review = UR: submitted with no consultant code yet, out of all latest revisions.',
    reviseOrRejected:
      'Revise / rejected = C + D, out of all latest revisions. This is the rejection rate, compared with the project target.',
    overdue:
      'Overdue Days above zero, read from the Excel as it was last saved, out of the latest revisions submitted and not yet returned.',
    lateVsPlan:
      'Not submitted (NS) latest revisions whose Planned Submission Date has passed today, out of all not-submitted rows.',
  },
} as const;
