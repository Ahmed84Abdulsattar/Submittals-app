import {
  LOG_TYPES,
  SubcontractorDirectorySchema,
  SubcontractorLogsSchema,
  SubcontractorProfileSchema,
  type KpiSummary,
  type LogType,
  type SubcontractorDirectory,
  type SubcontractorLogs,
  type SubcontractorProfile,
} from '@innovo/contracts';
import {
  combineSubcontractorLogs,
  computeSubcontractorProfile,
  subcontractorDirectory,
  subcontractorLogPart,
  type IsoDate,
} from '@innovo/domain';
import { buildKpiSummary, effectiveRowsOf, kpiFilterOf, type KpiFilters, type ProjectInput } from './kpi-summary';
import type { ReportProject, SourceFileDirectory, SubmittalReader } from './ports';

/**
 * `loadProjectInput` of many projects: rows, corrections and active files of ALL of them in a
 * fixed number of batched reads, not three per project. In the order of `projects`.
 */
export async function loadProjectInputs(
  submittals: SubmittalReader,
  files: SourceFileDirectory,
  projects: readonly ReportProject[],
  logType?: LogType,
): Promise<ProjectInput[]> {
  if (projects.length === 0) return [];
  const ids = projects.map((p) => p.id);
  const [data, stamps] = await Promise.all([submittals.loadProjectsRows(ids, logType), files.activeFilesOf(ids)]);
  return projects.map((project) => ({
    project,
    data: data.get(project.id) ?? { rows: [], corrections: [] },
    files: stamps.get(project.id) ?? [],
  }));
}

/**
 * The portfolio KPI and subcontractor answers as 1.2.0 computed them, from every row of every project at once (ADR-0030
 * "Proof" 2): the oracle the digest path is compared with, in unit tests and in the endpoint suite. Same projects, in
 * the same order, as the use cases select them.
 */
export interface ReferenceScope {
  readonly submittals: SubmittalReader;
  readonly files: SourceFileDirectory;
  readonly projects: readonly ReportProject[];
  readonly today: IsoDate;
}

export async function referencePortfolioKpis(scope: ReferenceScope, filters: KpiFilters): Promise<KpiSummary> {
  const inputs = await loadProjectInputs(scope.submittals, scope.files, scope.projects, filters.logType);
  return buildKpiSummary({ inputs, filters, reportDate: scope.today, portfolio: true });
}

async function rowsOf(scope: ReferenceScope, filters: KpiFilters) {
  const inputs = await loadProjectInputs(scope.submittals, scope.files, scope.projects, filters.logType);
  return {
    inputs,
    projects: inputs.map((i) => ({ ...effectiveRowsOf(i), projectId: i.project.id })),
    options: { today: scope.today, filter: kpiFilterOf(filters) },
  };
}

export async function referenceSubcontractorDirectory(scope: ReferenceScope, filters: KpiFilters): Promise<SubcontractorDirectory> {
  const { projects, options } = await rowsOf(scope, filters);
  return SubcontractorDirectorySchema.parse({ items: subcontractorDirectory(projects, options) });
}

/** Null where the use case answers SubcontractorNotFound. */
export async function referenceSubcontractorProfile(
  scope: ReferenceScope,
  key: string,
  filters: KpiFilters,
): Promise<SubcontractorProfile | null> {
  const { inputs, projects, options } = await rowsOf(scope, filters);
  const profile = computeSubcontractorProfile(projects, key, options);
  if (profile === null) return null;
  const headerOf = new Map(inputs.map((i) => [i.project.id, i.project]));
  return SubcontractorProfileSchema.parse({
    ...profile,
    logType: filters.logType,
    projects: profile.projects.flatMap((p) => {
      const header = headerOf.get(p.projectId);
      return header === undefined ? [] : [{ ...p, code: header.code, name: header.name }];
    }),
  });
}

/** Null where the use case answers SubcontractorNotFound. `filters.logType` is replaced by each log type in turn. */
export async function referenceSubcontractorLogs(
  scope: ReferenceScope,
  key: string,
  filters: KpiFilters,
): Promise<SubcontractorLogs | null> {
  const parts = [];
  for (const logType of LOG_TYPES as readonly LogType[]) {
    const { projects, options } = await rowsOf(scope, { ...filters, logType });
    parts.push(subcontractorLogPart(projects, key, logType, options));
  }
  const logs = combineSubcontractorLogs(key, parts);
  return logs === null ? null : SubcontractorLogsSchema.parse(logs);
}
