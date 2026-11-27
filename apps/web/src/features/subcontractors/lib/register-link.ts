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

/** The register opened on what a ledger figure counts (its status letters or the overdue flag), with the page's filters. */
export function figureHref(projectId: string, filters: ReportFilters, target: TileTarget): string {
  const params = buildReportParams(new URLSearchParams({ [PROJECT_PARAM]: projectId }), projectFilters(filters));
  if (target.status && target.status.length > 0) params.set('status', target.status.join(','));
  if (target.overdue) params.set('overdue', 'true');
  return `/submittals?${params.toString()}`;
}
