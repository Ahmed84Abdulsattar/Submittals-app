import type {
  CorrectionListQuery,
  DataChecksQuery,
  FileAction,
  FileListQuery,
  ReviewRowListQuery,
  IssueListQuery,
  IssueType,
  LessonListQuery,
  LogType,
  PortfolioFilters,
  PortfolioCorrectionQuery,
  PortfolioSubmittalQuery,
  SnapshotQuery,
  SnapshotRowQuery,
  SubcontractorLogsQuery,
  SubcontractorQuery,
  SubmittalFilters,
  SubmittalListQuery,
  PortfolioUpdatesQuery,
  UpdatesQuery,
} from '@innovo/contracts';

/**
 * TanStack Query keys, one place so mutations can invalidate exactly what they changed.
 * Every project key starts with the project id: switching project never shows another project's cache.
 * Portfolio and session keys start with their own word, so a project prefix never touches them.
 * Feature hooks are built from these keys and the ApiClient methods.
 */
export const queryKeys = {
  health: () => ['health'] as const,
  appConfig: () => ['app-config'] as const,
  me: () => ['me'] as const,
  users: () => ['users'] as const,

  /** Prefix of every project list (invalidate this one). */
  projects: () => ['projects'] as const,
  /** The projects the caller may see (side panel, scope bar, pickers): under the prefix, so it refreshes with it. */
  visibleProjects: () => ['projects', 'visible'] as const,
  project: (projectId: string) => [projectId, 'project'] as const,
  /** What deleting the project would remove. */
  deletePreview: (projectId: string) => [projectId, 'delete-preview'] as const,
  referenceLists: (projectId: string) => [projectId, 'reference-lists'] as const,
  filterOptions: (projectId: string, logType: LogType) =>
    [projectId, 'filter-options', logType] as const,

  /** Prefix of every submittal query of a project (lists, details, revisions...): invalidate after a sync or a correction. */
  submittalsAll: (projectId: string) => [projectId, 'submittals'] as const,
  submittalList: (projectId: string, query: SubmittalListQuery) =>
    [projectId, 'submittals', 'list', query] as const,
  submittal: (projectId: string, submittalId: string) =>
    [projectId, 'submittals', 'detail', submittalId] as const,
  revisions: (projectId: string, submittalId: string) =>
    [projectId, 'submittals', 'revisions', submittalId] as const,
  submittalHistory: (projectId: string, submittalId: string) =>
    [projectId, 'submittals', 'history', submittalId] as const,
  updates: (projectId: string, query: UpdatesQuery) => [projectId, 'updates', query] as const,
  dataChecks: (projectId: string, query: DataChecksQuery) => [projectId, 'data-checks', query] as const,
  rowCorrections: (projectId: string, submittalId: string) =>
    [projectId, 'submittals', 'corrections', submittalId] as const,
  comments: (projectId: string, submittalId: string) =>
    [projectId, 'submittals', 'comments', submittalId] as const,
  attachments: (projectId: string, submittalId: string) =>
    [projectId, 'submittals', 'attachments', submittalId] as const,
  corrections: (projectId: string, query: CorrectionListQuery = {}) =>
    [projectId, 'corrections', query] as const,

  kpis: (projectId: string, filters: SubmittalFilters) => [projectId, 'kpis', filters] as const,
  packages: (projectId: string, logType: LogType) => [projectId, 'packages', logType] as const,
  months: (projectId: string, logType: LogType) => [projectId, 'months', logType] as const,
  snapshot: (projectId: string, month: string, query: SnapshotQuery) =>
    [projectId, 'snapshots', month, 'detail', query] as const,
  snapshotVersions: (projectId: string, month: string, logType: LogType) =>
    [projectId, 'snapshots', month, 'versions', logType] as const,
  snapshotRows: (projectId: string, month: string, query: SnapshotRowQuery) =>
    [projectId, 'snapshots', month, 'rows', query] as const,
  snapshotsAll: (projectId: string) => [projectId, 'snapshots'] as const,
  monthReport: (projectId: string, month: string) => [projectId, 'month-report', month] as const,
  /** The month reports of every project: an issue can name several projects, and stop naming one. */
  isMonthReport: (key: readonly unknown[]): boolean => key[1] === 'month-report',

  /** The SharePoint connection (admins). */
  sharepointStatus: () => ['integrations', 'sharepoint'] as const,
  sourceFiles: (projectId: string) => [projectId, 'sync', 'source-files'] as const,
  syncRun: (projectId: string, runId: string) => [projectId, 'sync', 'run', runId] as const,
  syncAll: (projectId: string) => [projectId, 'sync'] as const,

  /** Import area v2 (D32 to D35). `filesAll` is the prefix: invalidate it after an upload, a file action or a review decision. */
  filesAll: () => ['files'] as const,
  files: (query: FileListQuery = {}) => ['files', 'list', query] as const,
  file: (fileId: string) => ['files', 'detail', fileId] as const,
  filePreview: (fileId: string, action: FileAction) =>
    ['files', 'preview', fileId, action] as const,
  fileReviewRows: (fileId: string, query: Omit<ReviewRowListQuery, 'fileId'> = {}) =>
    ['files', 'review-rows', fileId, query] as const,
  reviewRows: (query: ReviewRowListQuery = {}) => ['files', 'review-rows', 'all', query] as const,
  importAttention: () => ['files', 'attention'] as const,
  adminProjects: () => ['projects', 'admin'] as const,

  /** Company-wide (D46): not under a project prefix, so a project invalidation leaves them alone. */
  issues: (query: IssueListQuery = {}) => ['issues', query] as const,
  issueCategories: (type: IssueType) => ['issues', 'by-category', type] as const,
  issuesAll: () => ['issues'] as const,
  lessons: (query: LessonListQuery = {}) => ['lessons', query] as const,
  lessonsAll: () => ['lessons'] as const,

  /** D62: under the portfolio prefix, so closing a month (a project invalidation) refreshes it too. */
  monthsAwaitingClose: () => ['portfolio', 'months-awaiting-close'] as const,
  portfolioProjects: (logType: LogType = 'SD') => ['portfolio', 'projects', logType] as const,
  portfolioFilterOptions: (logType: LogType) => ['portfolio', 'filter-options', logType] as const,
  portfolioUpdates: (query: PortfolioUpdatesQuery) => ['portfolio', 'updates', query] as const,
  portfolioKpis: (filters: PortfolioFilters) => ['portfolio', 'kpis', filters] as const,
  portfolioSubmittals: (query: PortfolioSubmittalQuery) =>
    ['portfolio', 'submittals', query] as const,
  portfolioCorrections: (query: PortfolioCorrectionQuery) => ['portfolio', 'corrections', query] as const,
  portfolioSnapshot: (month: string, logType: LogType) =>
    ['portfolio', 'snapshot', month, logType] as const,
  /** D42 subcontractor pages (portfolio-wide: invalidated with `portfolioAll`). */
  subcontractors: (query: SubcontractorQuery) => ['portfolio', 'subcontractors', query] as const,
  subcontractor: (key: string, query: SubcontractorQuery) =>
    ['portfolio', 'subcontractors', key, query] as const,
  /** Every subcontractor name of every log, to choose two to merge (ADR-0015 A2). */
  subcontractorNames: () => ['portfolio', 'subcontractors', 'names'] as const,
  subcontractorMerges: () => ['subcontractor-merges'] as const,
  subcontractorLogs: (key: string, query: SubcontractorLogsQuery) =>
    ['portfolio', 'subcontractors', key, 'logs', query] as const,
  /** Prefix of everything portfolio-wide: invalidate after any change to a project's data. */
  portfolioAll: () => ['portfolio'] as const,
} as const;
