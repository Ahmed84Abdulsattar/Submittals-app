import { listParam } from '@innovo/contracts';
import { PROJECT_PARAM, buildReportParams, projectFilters, type ReportFilters } from '../filters';
import type { TileTarget } from './summary-tiles';

/**
 * The register opened on what a figure counts: the page's own filters, with the figure's status letters, flag or bar
 * (a discipline, a category, a building) on top. One project, or every project when `projectId` is null (D49). The
 * register shows exactly as many rows as the figure says (contract test "every figure opens its rows").
 */
export function figureHref(projectId: string | null, filters: ReportFilters, target: TileTarget): string {
  const { status, overdue, lateVsPlan, ...bar } = target;
  const start = new URLSearchParams(projectId === null ? {} : { [PROJECT_PARAM]: projectId });
  const params = buildReportParams(start, { ...projectFilters(filters), ...bar });
  if (status && status.length > 0) params.set('status', listParam(status));
  if (overdue) params.set('overdue', 'true');
  if (lateVsPlan) params.set('lateVsPlan', 'true');
  return `/submittals?${params.toString()}`;
}
