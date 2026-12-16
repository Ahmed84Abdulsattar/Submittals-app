/** Wording of the Packages screen (ADR-0004). */
export const packagesMessages = {
  title: 'Packages',
  controls: 'Packages controls',
  logType: 'Log',
  noProjectTitle: 'No data yet',
  noProjectDescription: 'Upload a log on the Import page to see its packages.',
  latestCount: (count: string, n: number) => `${count} latest ${n === 1 ? 'submittal' : 'submittals'}`,
  intro:
    'A package is the value of Location 1 (Phase / Package / Cluster) in the project’s log. Only the latest revision of each submittal is counted.',
  overdueSaved: (savedAt: string) => `Overdue is as written in the Excel, saved ${savedAt} (UTC).`,
  /** The group of the rows whose Location 1 is blank. */
  notSet: 'No Location 1 in the log',
  allBlankTitle: 'No submittal of this log has a Location 1',
  allBlank:
    'Every submittal is in one group below. Fill the Location 1 column in the Excel log and sync it to see the packages.',
  noColumnTitle: (log: string) => `The ${log} log has no packages`,
  noColumn:
    'Its Excel template has no Location 1 column, so its submittals cannot be split by package. They are all in the register.',
  openRegister: 'Open the register',
  emptyTitle: 'No submittals in this log',
  emptyDescription: 'The packages appear here once the log has submittals.',
  table: {
    caption: (log: string) => `Packages, ${log}`,
    allPackages: 'All packages',
    /** Full text of a package link: what opens, and where. */
    open: (name: string) => `${name}: open in the register`,
    /** The register separates several filter values with commas, so it cannot filter on one that contains a comma. */
    comma: 'The register cannot filter on a Location 1 that contains a comma.',
    columns: {
      name: 'Package',
      total: 'Total',
      approved: 'Approved',
      underReview: 'Under review',
      reviseOrRejected: 'Revise / rejected',
      overdue: 'Overdue',
      lateVsPlan: 'Late vs plan',
      approvalRate: 'Approval rate',
    },
  },
} as const;
