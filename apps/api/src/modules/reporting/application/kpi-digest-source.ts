import { KpiSummarySchema, type KpiSummary, type LogType } from '@innovo/contracts';
import {
  digestOf,
  isUnfiltered,
  kpiSummaryOfDigests,
  monthlyProgressOfDigests,
  reviewTimesOfDigests,
  subcontractorKpisOfDigests,
  tilesOf,
  type IsoDate,
  type KpiDigest,
  type KpiOptions,
  type ProjectDigest,
} from '@innovo/domain';
import { effectiveRowsOf, fileLastSavedAt, kpiFilterOf, type KpiFilters } from './kpi-summary';
import type { ReportProject, SourceFileDirectory, SourceFileStamp, SubmittalReader } from './ports';

/** One project's KPI digest of the log type in scope, with its header and active files (ADR-0030 section 4). */
export interface DigestInput {
  readonly project: ReportProject;
  readonly digest: KpiDigest;
  readonly files: readonly SourceFileStamp[];
}

export interface DigestRequest {
  readonly submittals: SubmittalReader;
  readonly files: SourceFileDirectory;
  /** In the order the results list them. */
  readonly projects: readonly ReportProject[];
  readonly filters: KpiFilters;
  readonly today: IsoDate;
}

/** What the `...OfDigests` rules take: the digests in project order with each project's own settings. */
export const projectDigestsOf = (inputs: readonly DigestInput[]): ProjectDigest[] =>
  inputs.map((i) => ({ projectId: i.project.id, settings: i.project.settings, digest: i.digest }));

/**
 * The digests of the projects, in their order (ADR-0030 section 2). No dimension filter and no date range: the digests
 * `submittals` stores with every log, a few small reads. Any filter: each project's log is loaded, digested and dropped
 * before the next (memory of one log at a time); the same rule, so the same figures.
 */
export async function digestsFor(request: DigestRequest): Promise<DigestInput[]> {
  const { submittals, files, projects, filters, today } = request;
  if (projects.length === 0) return [];
  const filter = kpiFilterOf(filters);
  const ids = projects.map((p) => p.id);
  const stamps = await files.activeFilesOf(ids);
  const digestOfRows = isUnfiltered(filter) ? await storedDigests(submittals, ids, filters, today) : null;
  const inputs: DigestInput[] = [];
  for (const project of projects) {
    const digest = digestOfRows?.(project) ?? (await computedDigest(submittals, project, filters.logType, { today, filter }));
    inputs.push({ project, digest, files: stamps.get(project.id) ?? [] });
  }
  return inputs;
}

/**
 * The stored digests; a project the store has none for has no rows in the log: the digest of no rows. Known limit
 * (1.2.1): `today` is reporting's clock, the digests are built for the guard's day; a request that crosses midnight may
 * pair digests of the next day with this report date until the next request.
 */
async function storedDigests(submittals: SubmittalReader, ids: readonly string[], filters: KpiFilters, today: IsoDate) {
  const stored = await submittals.loadKpiDigests(ids, filters.logType);
  const filter = { logTypes: [filters.logType] };
  return (project: ReportProject): KpiDigest =>
    stored.get(project.id) ?? digestOf({ rows: [], settings: project.settings }, { today, filter });
}

/** One project's log through the log cache, digested with the filter; the rows are dropped when this returns. */
async function computedDigest(submittals: SubmittalReader, project: ReportProject, logType: LogType, options: KpiOptions) {
  const data = await submittals.loadProjectRows(project.id, logType);
  return digestOf(effectiveRowsOf({ project, data, files: [] }), options);
}

export interface DigestKpiRequest {
  readonly inputs: readonly DigestInput[];
  readonly filters: KpiFilters;
  readonly reportDate: IsoDate;
}

/**
 * The portfolio's KPI summary from the digests (ADR-0030 section 4): what `buildKpiSummary` gives from the rows of the
 * same projects, with one tile row per project. One project's summary still comes from its rows (`buildKpiSummary`).
 */
export function portfolioKpiSummaryOf(request: DigestKpiRequest): KpiSummary {
  const { inputs, filters, reportDate } = request;
  const projects = projectDigestsOf(inputs);
  return KpiSummarySchema.parse({
    ...kpiSummaryOfDigests(projects, reportDate),
    scope: { projectIds: inputs.map((i) => i.project.id), filters: { ...filters } },
    subcontractors: subcontractorKpisOfDigests(projects),
    monthlyProgress: monthlyProgressOfDigests(projects, reportDate),
    reviewTimes: reviewTimesOfDigests(projects),
    byProject: inputs.map((i) => ({ projectId: i.project.id, code: i.project.code, name: i.project.name, tiles: tilesOf(i.digest.tally) })),
    fileLastSavedAt: fileLastSavedAt(inputs, filters.logType),
  });
}
