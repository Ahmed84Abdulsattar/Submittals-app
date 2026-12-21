import type {
  CreateSubcontractorMerge,
  BaselineResult,
  PortfolioCloseQueued,
  CloseBaseline,
  CloseMonth,
  KpiSummary,
  LogType,
  MonthAwaitingCloseList,
  MonthEndSnapshot,
  MonthReport,
  MonthStatusList,
  PackageBreakdown,
  PortfolioFilters,
  PortfolioSnapshot,
  RecloseSnapshot,
  SaveMonthReport,
  SnapshotExportFormat,
  SnapshotQuery,
  SnapshotRowPage,
  SnapshotRowQuery,
  SnapshotVersionList,
  SubcontractorDirectory,
  SubcontractorLogs,
  SubcontractorLogsQuery,
  SubcontractorMerge,
  SubcontractorMergeList,
  SubcontractorProfile,
  SubcontractorQuery,
  SubmittalFilters,
} from '@innovo/contracts';

/** KPIs and frozen month-end reports. */
export interface ReportingApi {
  /** KPIs of one log type (D40); never combined across logs. */
  getKpis(projectId: string, filters: SubmittalFilters): Promise<KpiSummary>;
  /** ADR-0023: the KPIs of each package (Location 1) of one log; they add up to the project's. */
  getPackages(projectId: string, logType: LogType): Promise<PackageBreakdown>;
  getPortfolioKpis(filters: PortfolioFilters): Promise<KpiSummary>;
  /** D42: subcontractors across the visible ACTIVE projects (one log type), keyed by normalised name. */
  listSubcontractors(query: SubcontractorQuery): Promise<SubcontractorDirectory>;
  /** D42: one subcontractor's KPIs per project and monthly history. 404 for an unknown key or `(none)`. */
  getSubcontractor(key: string, query: SubcontractorQuery): Promise<SubcontractorProfile>;
  /** Their Shop Drawings, Materials and As Built side by side, never added together (D40). 404 when no log names them. */
  getSubcontractorLogs(key: string, query: SubcontractorLogsQuery): Promise<SubcontractorLogs>;
  /** Admin (`subcontractors:merge`, ADR-0015 A2): names that count as another subcontractor, newest first. */
  listSubcontractorMerges(): Promise<SubcontractorMergeList>;
  /** 400 when the two names already count as one, 409 when another merge is in the way. */
  mergeSubcontractors(input: CreateSubcontractorMerge): Promise<SubcontractorMerge>;
  undoSubcontractorMerge(mergeId: string, reason: string): Promise<void>;

  /** Closed months, ended months not yet closed, and the current month (LIVE). */
  listMonths(projectId: string, logType: LogType): Promise<MonthStatusList>;
  /** Admin (`snapshot:close`, D62): every ended month not closed yet over the ACTIVE projects, newest month first. */
  listMonthsAwaitingClose(): Promise<MonthAwaitingCloseList>;
  /** The written month-end report (ADR-0010 A4). 404 for a draft when the user may not close months. */
  getMonthReport(projectId: string, month: string): Promise<MonthReport>;
  /** Admin: saves the written part; a frozen month needs a reason and gets a new version. */
  saveMonthReport(projectId: string, month: string, input: SaveMonthReport): Promise<MonthReport>;
  /** The newest version unless `version` is given. 404 when the month is not closed. */
  getSnapshot(projectId: string, month: string, query: SnapshotQuery): Promise<MonthEndSnapshot>;
  listSnapshotVersions(
    projectId: string,
    month: string,
    logType: LogType,
  ): Promise<SnapshotVersionList>;
  listSnapshotRows(
    projectId: string,
    month: string,
    query: SnapshotRowQuery,
  ): Promise<SnapshotRowPage>;
  /** Admin: closes an ended month for one project: one log type, or every log type it has when omitted. 409 if not ended. */
  closeMonth(projectId: string, month: string, input?: CloseMonth): Promise<SnapshotVersionList>;
  /** Admin: closes every waiting month of the project up to and including `upTo`, oldest first, as a baseline (ADR-0010 A5). */
  closeBaseline(projectId: string, input: CloseBaseline): Promise<BaselineResult>;
  /**
   * Admin: queues the close of an ended month for every active project that still has an open log of it (202, M4).
   * Each project closes in the background; its snapshot appears at getSnapshot. Empty `queued`: nothing left to close.
   */
  closePortfolioMonth(month: string): Promise<PortfolioCloseQueued>;
  /** Admin: new version of a closed month; the previous versions are kept. */
  recloseMonth(
    projectId: string,
    month: string,
    input: RecloseSnapshot,
  ): Promise<SnapshotVersionList>;
  /** Sum of the log type's project snapshots of the month (never across logs). */
  getPortfolioSnapshot(month: string, logType: LogType): Promise<PortfolioSnapshot>;
  /** Every closed log of the month in one PDF, with the written report once. */
  exportMonthReport(projectId: string, month: string): Promise<Blob>;
  exportSnapshot(
    projectId: string,
    month: string,
    format: SnapshotExportFormat,
    logType: LogType,
  ): Promise<Blob>;
}
