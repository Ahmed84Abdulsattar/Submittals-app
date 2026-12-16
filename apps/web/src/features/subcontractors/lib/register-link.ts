import type { Submittal } from '@innovo/contracts';
import { PROJECT_PARAM, buildReportParams, projectFilters, type ReportFilters } from '@/shared/filters';
import type { TileTarget } from '@/shared/kpi';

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

/**
 * The register opened on what a figure counts (its status letters or the overdue flag), with the page's filters: on one
 * project, or on all of them when `projectId` is null (the register shows every project without one, D49).
 */
export function figureHref(projectId: string | null, filters: ReportFilters, target: TileTarget): string {
  const start = new URLSearchParams(projectId === null ? {} : { [PROJECT_PARAM]: projectId });
  const params = buildReportParams(start, projectFilters(filters));
  if (target.status && target.status.length > 0) params.set('status', target.status.join(','));
  if (target.overdue) params.set('overdue', 'true');
  if (target.lateVsPlan) params.set('lateVsPlan', 'true');
  return `/submittals?${params.toString()}`;
}

/** One submittal in the register: its project, the list it was chosen from as filters, and its drawer open. */
export function rowHref(row: Pick<Submittal, 'id' | 'projectId'>, filters: ReportFilters, target: TileTarget): string {
  return `${figureHref(row.projectId, filters, target)}&open=${encodeURIComponent(row.id)}`;
}
