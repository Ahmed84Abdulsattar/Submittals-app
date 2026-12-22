import { plural } from '@/shared/i18n';

/** Subcontractors wording (ADR-0004). */
export const subcontractorsMessages = {
  title: 'Subcontractors',
  latestCount: (n: number) => plural(n, 'latest submittal'),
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
    inProjects: (n: number) => plural(n, 'project'),
    distribution: {
      approved: 'Approved',
      reviseOrRejected: 'Revise / rejected',
      underReview: 'Under review',
      of: (total: string) => `of ${total}`,
    },
    columns: {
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
