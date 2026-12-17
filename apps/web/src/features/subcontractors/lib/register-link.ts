import type { Submittal } from '@innovo/contracts';
import { PROJECT_PARAM, buildReportParams, type ReportFilters } from '@/shared/filters';
import { figureHref, type TileTarget } from '@/shared/kpi';

/** The subcontractor directory never shows this key as a page: it collects the rows with a blank subcontractor. */
export const NO_SUBCONTRACTOR_KEY = '(none)';

/**
 * A subcontractor's page (D42): the log and the date range travel along, and the chosen project (if any) becomes the
 * project the page opens on. Other filters stay on the list.
 */
export function profileHref(key: string, filters: ReportFilters, projectId: string | null): string {
  const start = new URLSearchParams(projectId === null ? {} : { [PROJECT_PARAM]: projectId });
  const params = buildReportParams(start, { logType: filters.logType, from: filters.from, to: filters.to });
  const qs = params.toString();
  return `/subcontractors/${encodeURIComponent(key)}${qs ? `?${qs}` : ''}`;
}

/** Where a row of the list goes: the subcontractor's page; the rows that name nobody have none, so the register lists them. */
export function rowHrefOf(key: string, filters: ReportFilters, projectId: string | null): string {
  if (key !== NO_SUBCONTRACTOR_KEY) return profileHref(key, filters, projectId);
  return figureHref(projectId, { ...filters, subcontractor: [NO_SUBCONTRACTOR_KEY] }, {});
}

/** One submittal in the register: its project, the list it was chosen from as filters, and its drawer open. */
export function rowHref(row: Pick<Submittal, 'id' | 'projectId'>, filters: ReportFilters, target: TileTarget): string {
  return `${figureHref(row.projectId, filters, target)}&open=${encodeURIComponent(row.id)}`;
}
