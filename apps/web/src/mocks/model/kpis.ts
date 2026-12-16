import {
  KpiSummarySchema,
  type KpiSummary,
  type LogType,
  type SubmittalFilters,
} from '@innovo/contracts';
import {
  computeKpis,
  computeMonthlyProgress,
  computePortfolioKpis,
  computeReviewTimes,
  computeSubcontractorKpis,
  type IsoDate,
  type ProjectRows,
} from '@innovo/domain';
import { kpiFilterOf } from './filters';
import { settingsOf, type ProjectData } from './project-data';
import { isLive, viewRows } from './rows';

type Filters = Omit<SubmittalFilters, 'sort'>;

/** Effective rows of a project that count in KPIs (not retired, not removed from the file). */
export function kpiRows(data: ProjectData, today: IsoDate): ProjectRows {
  const rows = viewRows(data, today)
    .filter(isLive)
    .map((view) => view.effective.row);
  return { rows, settings: settingsOf(data.project) };
}

/** The oldest "last saved" time among the active files in scope: how current the Overdue figures are. */
export function fileLastSavedAt(projects: readonly ProjectData[], logType: LogType): string | null {
  const times = projects.flatMap((p) =>
    p.files
      .filter((f) => f.status === 'ACTIVE' && f.logType === logType)
      .map((f) => f.lastModified),
  );
  return times.length === 0 ? null : (times.sort()[0] ?? null);
}

export interface KpiRequest {
  readonly projects: readonly ProjectData[];
  readonly filters: Filters;
  readonly today: IsoDate;
  /** True for the portfolio: adds one tile row per project. */
  readonly portfolio: boolean;
  /** Replaces the report date (a closed month reports as of its last day). */
  readonly reportDate?: IsoDate;
}

/**
 * KPIs of one project or the portfolio, all computed by @innovo/domain on effective values. Register-only filters
 * (status, revision state, overdue, q, retired, removed) do not apply to KPIs. Counts are summed across projects and
 * the rates recomputed from the sums. Always one log type (D40): `filters.logType`.
 */
export function buildKpiSummary(request: KpiRequest): KpiSummary {
  const { projects, filters, portfolio } = request;
  const today = request.reportDate ?? request.today;
  const filter = kpiFilterOf(filters);
  const options = { today, filter };
  const sources = projects.map((p) => kpiRows(p, today));
  const summary = computePortfolioKpis(sources, options);
  return KpiSummarySchema.parse({
    ...summary,
    scope: { projectIds: projects.map((p) => p.project.id), filters: { ...filters } },
    subcontractors: computeSubcontractorKpis(sources, options),
    monthlyProgress: computeMonthlyProgress(sources, options),
    reviewTimes: computeReviewTimes(sources, options),
    byProject: portfolio
      ? projects.map((p, i) => ({
          projectId: p.project.id,
          code: p.project.code,
          name: p.project.name,
          tiles: computeKpis(sources[i]?.rows ?? [], settingsOf(p.project), options).tiles,
        }))
      : [],
    fileLastSavedAt: fileLastSavedAt(projects, filters.logType),
  });
}
