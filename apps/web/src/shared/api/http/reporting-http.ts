import {
  KpiSummarySchema,
  BaselineResultSchema,
  PortfolioCloseQueuedSchema,
  MonthAwaitingCloseListSchema,
  MonthEndSnapshotSchema,
  MonthReportSchema,
  MonthStatusListSchema,
  PackageBreakdownSchema,
  PortfolioSnapshotSchema,
  SnapshotRowPageSchema,
  SnapshotVersionListSchema,
  SubcontractorDirectorySchema,
  SubcontractorLogsSchema,
  SubcontractorMergeListSchema,
  SubcontractorMergeSchema,
  SubcontractorProfileSchema,
  snapshotQueryToParams,
  submittalQueryToParams,
  SnapshotExportFormatSchema,
  type BaselineResult,
  type PortfolioCloseQueued,
  type CloseBaseline,
  type CloseMonth,
  type KpiSummary,
  type LogType,
  type MonthAwaitingCloseList,
  type MonthEndSnapshot,
  type MonthReport,
  type MonthStatusList,
  type PackageBreakdown,
  type PortfolioFilters,
  type SnapshotExportFormat,
  type PortfolioSnapshot,
  type RecloseSnapshot,
  type SaveMonthReport,
  type SnapshotQuery,
  type SnapshotRowPage,
  type SnapshotRowQuery,
  type SnapshotVersionList,
  type SubmittalFilters,
  type SubcontractorDirectory,
  type SubcontractorLogs,
  type SubcontractorLogsQuery,
  type CreateSubcontractorMerge,
  type SubcontractorMerge,
  type SubcontractorMergeList,
  type SubcontractorProfile,
  type SubcontractorQuery,
} from '@innovo/contracts';
import type { ReportingApi } from '../api-client';
import { enc, projectPath, snapshotPath } from './http-base';
import { RegisterHttp } from './register-http';

const monthReportPath = (projectId: string, month: string): string =>
  `${projectPath(projectId)}/month-reports/${enc(month)}`;
const logTypeParams = (logType: LogType): URLSearchParams => new URLSearchParams({ logType });

/** KPIs and month-end snapshots. */
export abstract class ReportingHttp extends RegisterHttp implements ReportingApi {
  getKpis(projectId: string, filters: SubmittalFilters): Promise<KpiSummary> {
    return this.transport.json('GET', `${projectPath(projectId)}/kpis`, KpiSummarySchema, {
      params: submittalQueryToParams(filters),
    });
  }

  getPackages(projectId: string, logType: LogType): Promise<PackageBreakdown> {
    return this.transport.json('GET', `${projectPath(projectId)}/packages`, PackageBreakdownSchema, {
      params: logTypeParams(logType),
    });
  }

  getPortfolioKpis(filters: PortfolioFilters): Promise<KpiSummary> {
    return this.transport.json('GET', '/portfolio/kpis', KpiSummarySchema, {
      params: submittalQueryToParams(filters),
    });
  }

  listSubcontractors(query: SubcontractorQuery): Promise<SubcontractorDirectory> {
    return this.transport.json('GET', '/portfolio/subcontractors', SubcontractorDirectorySchema, {
      params: submittalQueryToParams(query),
    });
  }

  getSubcontractor(key: string, query: SubcontractorQuery): Promise<SubcontractorProfile> {
    return this.transport.json(
      'GET',
      `/portfolio/subcontractors/${enc(key)}`,
      SubcontractorProfileSchema,
      { params: submittalQueryToParams(query) },
    );
  }

  getSubcontractorLogs(key: string, query: SubcontractorLogsQuery): Promise<SubcontractorLogs> {
    return this.transport.json(
      'GET',
      `/portfolio/subcontractors/${enc(key)}/logs`,
      SubcontractorLogsSchema,
      { params: submittalQueryToParams(query) },
    );
  }

  listSubcontractorMerges(): Promise<SubcontractorMergeList> {
    return this.transport.json('GET', '/subcontractor-merges', SubcontractorMergeListSchema);
  }

  mergeSubcontractors(input: CreateSubcontractorMerge): Promise<SubcontractorMerge> {
    return this.transport.json('POST', '/subcontractor-merges', SubcontractorMergeSchema, { json: input });
  }

  undoSubcontractorMerge(mergeId: string, reason: string): Promise<void> {
    return this.transport.empty('POST', `/subcontractor-merges/${enc(mergeId)}/undo`, { json: { reason } });
  }

  listMonths(projectId: string, logType: LogType): Promise<MonthStatusList> {
    return this.transport.json('GET', `${projectPath(projectId)}/months`, MonthStatusListSchema, {
      params: logTypeParams(logType),
    });
  }

  listMonthsAwaitingClose(): Promise<MonthAwaitingCloseList> {
    return this.transport.json('GET', '/months/awaiting-close', MonthAwaitingCloseListSchema);
  }

  getMonthReport(projectId: string, month: string): Promise<MonthReport> {
    return this.transport.json('GET', monthReportPath(projectId, month), MonthReportSchema);
  }

  saveMonthReport(projectId: string, month: string, input: SaveMonthReport): Promise<MonthReport> {
    return this.transport.json('PUT', monthReportPath(projectId, month), MonthReportSchema, { json: input });
  }

  getSnapshot(projectId: string, month: string, query: SnapshotQuery): Promise<MonthEndSnapshot> {
    return this.transport.json('GET', snapshotPath(projectId, month), MonthEndSnapshotSchema, {
      params: snapshotQueryToParams(query),
    });
  }

  listSnapshotVersions(
    projectId: string,
    month: string,
    logType: LogType,
  ): Promise<SnapshotVersionList> {
    return this.transport.json(
      'GET',
      `${snapshotPath(projectId, month)}/versions`,
      SnapshotVersionListSchema,
      {
        params: logTypeParams(logType),
      },
    );
  }

  listSnapshotRows(
    projectId: string,
    month: string,
    query: SnapshotRowQuery,
  ): Promise<SnapshotRowPage> {
    return this.transport.json(
      'GET',
      `${snapshotPath(projectId, month)}/rows`,
      SnapshotRowPageSchema,
      {
        params: snapshotQueryToParams(query),
      },
    );
  }

  closeMonth(projectId: string, month: string, input?: CloseMonth): Promise<SnapshotVersionList> {
    return this.transport.json(
      'POST',
      `${snapshotPath(projectId, month)}/close`,
      SnapshotVersionListSchema,
      input === undefined ? undefined : { json: input },
    );
  }

  closeBaseline(projectId: string, input: CloseBaseline): Promise<BaselineResult> {
    return this.transport.json('POST', `${projectPath(projectId)}/months/baseline`, BaselineResultSchema, { json: input });
  }

  closePortfolioMonth(month: string): Promise<PortfolioCloseQueued> {
    return this.transport.json(
      'POST',
      `/portfolio/snapshots/${enc(month)}/close`,
      PortfolioCloseQueuedSchema,
    );
  }

  recloseMonth(
    projectId: string,
    month: string,
    input: RecloseSnapshot,
  ): Promise<SnapshotVersionList> {
    return this.transport.json(
      'POST',
      `${snapshotPath(projectId, month)}/reclose`,
      SnapshotVersionListSchema,
      {
        json: input,
      },
    );
  }

  getPortfolioSnapshot(month: string, logType: LogType): Promise<PortfolioSnapshot> {
    return this.transport.json(
      'GET',
      `/portfolio/snapshots/${enc(month)}`,
      PortfolioSnapshotSchema,
      {
        params: logTypeParams(logType),
      },
    );
  }

  exportMonthReport(projectId: string, month: string): Promise<Blob> {
    return this.transport.blob('GET', `${snapshotPath(projectId, month)}/report.pdf`);
  }

  exportSnapshot(
    projectId: string,
    month: string,
    format: SnapshotExportFormat,
    logType: LogType,
  ): Promise<Blob> {
    return this.transport.blob(
      'GET',
      `${snapshotPath(projectId, month)}/export.${SnapshotExportFormatSchema.parse(format)}`,
      {
        params: logTypeParams(logType),
      },
    );
  }
}
