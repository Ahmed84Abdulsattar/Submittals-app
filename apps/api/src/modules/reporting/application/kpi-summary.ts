import {
  KpiSummarySchema,
  type KpiSummary,
  type LogType,
  type SubmittalFilters,
} from '@innovo/contracts';
import {
  applyCorrections,
  computeKpis,
  computeMonthlyProgress,
  computePortfolioKpis,
  computeReviewTimes,
  computeSubcontractorKpis,
  type IsoDate,
  type KpiFilter,
  type ProjectRows as DomainProjectRows,
} from '@innovo/domain';
import type { ProjectRows, ReportProject, SourceFileStamp } from './ports';

/**
 * The dimension filters of the KPIs (register-only filters: status, revision state, overdue, q, retired, removed). Always
 * ONE log type (D40, ADR-0015 B): the logs are never combined.
 */
export type KpiFilters = Omit<SubmittalFilters, 'sort'>;

/** D5: the dimension filters shared by the register and the KPIs, as the domain's `KpiFilter`. */
export function kpiFilterOf(filters: KpiFilters): KpiFilter {
  const range = filters.from !== undefined || filters.to !== undefined;
  return {
    logTypes: [filters.logType],
    disciplines: filters.discipline,
    groups: filters.group,
    categories: filters.category,
    subcontractors: filters.subcontractor,
    location1: filters.location1,
    location2: filters.location2,
    location3: filters.location3,
    ...(range ? { dateRange: { from: filters.from ?? null, to: filters.to ?? null } } : {}),
  };
}

/** One project with its rows, ready for the rules. */
export interface ProjectInput {
  readonly project: ReportProject;
  readonly data: ProjectRows;
  readonly files: readonly SourceFileStamp[];
}

/**
 * Effective rows (corrections in effect applied) that count in KPIs: retired legacy rows are left out. The stored KPI
 * digest is built from the same rows by `kpiDigestOfLog` in submittals (ADR-0030); change both together.
 */
export function effectiveRowsOf(input: ProjectInput): DomainProjectRows {
  const { rows, corrections } = input.data;
  return {
    rows: rows.filter((r) => !r.retired).map((r) => applyCorrections(r, r.rowKey, corrections).row),
    settings: input.project.settings,
  };
}

/** The oldest "last saved" time among the files of the log type in scope: how current the Overdue figures are. */
export function fileLastSavedAt(inputs: readonly { readonly files: readonly SourceFileStamp[] }[], logType: LogType): string | null {
  const times = inputs.flatMap((i) => i.files.filter((f) => f.logType === logType).map((f) => f.lastSavedAt));
  const known = times.filter((t): t is string => t !== null).sort();
  return known[0] ?? null;
}

export interface KpiRequest {
  readonly inputs: readonly ProjectInput[];
  readonly filters: KpiFilters;
  readonly reportDate: IsoDate;
  /** True for the portfolio: adds one tile row per project. */
  readonly portfolio: boolean;
}

/**
 * KPIs of one log type of one project or the portfolio. Every figure comes from @innovo/domain on effective values;
 * counts are summed across projects and the rates recomputed from the sums (never averaged).
 */
export function buildKpiSummary(request: KpiRequest): KpiSummary {
  const { inputs, filters, reportDate } = request;
  const filter = kpiFilterOf(filters);
  const options = { today: reportDate, filter };
  const sources = inputs.map(effectiveRowsOf);
  return KpiSummarySchema.parse({
    ...computePortfolioKpis(sources, options),
    scope: { projectIds: inputs.map((i) => i.project.id), filters: { ...filters } },
    subcontractors: computeSubcontractorKpis(sources, options),
    monthlyProgress: computeMonthlyProgress(sources, options),
    reviewTimes: computeReviewTimes(sources, options),
    byProject: request.portfolio
      ? inputs.map((i, n) => ({
          projectId: i.project.id,
          code: i.project.code,
          name: i.project.name,
          tiles: computeKpis(sources[n]?.rows ?? [], i.project.settings, options).tiles,
        }))
      : [],
    fileLastSavedAt: fileLastSavedAt(inputs, filters.logType),
  });
}
