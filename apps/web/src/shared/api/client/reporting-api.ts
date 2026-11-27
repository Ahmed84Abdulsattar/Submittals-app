import type {
  CloseMonth,
  KpiSummary,
  LogType,
  MonthAwaitingCloseList,
  MonthEndSnapshot,
  MonthStatusList,
  PortfolioFilters,
  PortfolioSnapshot,
  RecloseSnapshot,
  SnapshotExportFormat,
  SnapshotQuery,
  SnapshotRowPage,
  SnapshotRowQuery,
  SnapshotVersionList,
  SubcontractorDirectory,
  SubcontractorProfile,
  SubcontractorQuery,
  SubmittalFilters,
} from '@innovo/contracts';

/** KPIs and frozen month-end reports. */
export interface ReportingApi {
  /** KPIs of one log type (D40); never combined across logs. */
  getKpis(projectId: string, filters: SubmittalFilters): Promise<KpiSummary>;
  getPortfolioKpis(filters: PortfolioFilters): Promise<KpiSummary>;
  /** D42: subcontractors across the visible ACTIVE projects (one log type), keyed by normalised name. */
  listSubcontractors(query: SubcontractorQuery): Promise<SubcontractorDirectory>;
  /** D42: one subcontractor's KPIs per project and monthly history. 404 for an unknown key or `(none)`. */
  getSubcontractor(key: string, query: SubcontractorQuery): Promise<SubcontractorProfile>;

  /** Closed months, ended months not yet closed, and the current month (LIVE). */
  listMonths(projectId: string, logType: LogType): Promise<MonthStatusList>;
  /** Admin (`snapshot:close`, D62): every ended month not closed yet over the ACTIVE projects, newest month first. */
  listMonthsAwaitingClose(): Promise<MonthAwaitingCloseList>;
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
  /** Admin: closes an ended month for every active project. */
  closePortfolioMonth(month: string): Promise<SnapshotVersionList>;
  /** Admin: new version of a closed month; the previous versions are kept. */
  recloseMonth(
    projectId: string,
    month: string,
    input: RecloseSnapshot,
  ): Promise<SnapshotVersionList>;
  /** Sum of the log type's project snapshots of the month (never across logs). */
  getPortfolioSnapshot(month: string, logType: LogType): Promise<PortfolioSnapshot>;
  exportSnapshot(
    projectId: string,
    month: string,
    format: SnapshotExportFormat,
    logType: LogType,
  ): Promise<Blob>;
}
