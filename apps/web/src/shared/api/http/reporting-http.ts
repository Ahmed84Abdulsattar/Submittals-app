import {
  KpiSummarySchema,
  MonthAwaitingCloseListSchema,
  MonthEndSnapshotSchema,
  MonthStatusListSchema,
  PortfolioSnapshotSchema,
  SnapshotRowPageSchema,
  SnapshotVersionListSchema,
  SubcontractorDirectorySchema,
  SubcontractorProfileSchema,
  snapshotQueryToParams,
  submittalQueryToParams,
  SnapshotExportFormatSchema,
  type CloseMonth,
  type KpiSummary,
  type LogType,
  type MonthAwaitingCloseList,
  type MonthEndSnapshot,
  type MonthStatusList,
  type PortfolioFilters,
  type SnapshotExportFormat,
  type PortfolioSnapshot,
  type RecloseSnapshot,
  type SnapshotQuery,
  type SnapshotRowPage,
  type SnapshotRowQuery,
  type SnapshotVersionList,
  type SubmittalFilters,
  type SubcontractorDirectory,
  type SubcontractorProfile,
  type SubcontractorQuery,
} from '@innovo/contracts';
import type { ReportingApi } from '../api-client';
import { enc, projectPath, snapshotPath } from './http-base';
import { RegisterHttp } from './register-http';

const logTypeParams = (logType: LogType): URLSearchParams => new URLSearchParams({ logType });

/** KPIs and month-end snapshots. */
export abstract class ReportingHttp extends RegisterHttp implements ReportingApi {
  getKpis(projectId: string, filters: SubmittalFilters): Promise<KpiSummary> {
    return this.transport.json('GET', `${projectPath(projectId)}/kpis`, KpiSummarySchema, {
      params: submittalQueryToParams(filters),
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

  listMonths(projectId: string, logType: LogType): Promise<MonthStatusList> {
    return this.transport.json('GET', `${projectPath(projectId)}/months`, MonthStatusListSchema, {
      params: logTypeParams(logType),
    });
  }

  listMonthsAwaitingClose(): Promise<MonthAwaitingCloseList> {
    return this.transport.json('GET', '/months/awaiting-close', MonthAwaitingCloseListSchema);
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

  closePortfolioMonth(month: string): Promise<SnapshotVersionList> {
    return this.transport.json(
      'POST',
      `/portfolio/snapshots/${enc(month)}/close`,
      SnapshotVersionListSchema,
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
