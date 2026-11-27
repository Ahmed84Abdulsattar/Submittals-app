/** Subcontractors wording (ADR-0004). */
export const subcontractorsMessages = {
  title: 'Subcontractors',
  latestCount: (count: string, n: number) => `${count} latest ${n === 1 ? 'submittal' : 'submittals'}`,
  toolbar: {
    search: 'Search subcontractors',
    searchPlaceholder: 'Search name',
  },
  table: {
    caption: 'Subcontractors',
    emptyTitle: 'No subcontractors yet',
    emptyDescription: 'Import the engineering log to load them.',
    filteredEmptyTitle: 'No subcontractors match',
    filteredEmptyDescription: 'Try a different search or clear the filters.',
    clear: 'Clear filters',
    distribution: {
      approved: 'Approved',
      reviseOrRejected: 'Revise / rejected',
      underReview: 'Under review',
      of: (total: string) => `of ${total}`,
    },
    columns: {
      rank: 'Rank',
      name: 'Subcontractor',
      projectCount: 'Projects',
      total: 'Total',
      distribution: 'Split',
      approved: 'Approved',
      underReview: 'Under review',
      reviseOrRejected: 'Revise / rejected',
      overdue: 'Overdue',
      approvalRate: 'Approval rate',
    },
  },
} as const;
