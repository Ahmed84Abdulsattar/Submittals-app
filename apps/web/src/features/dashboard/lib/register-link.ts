import { buildReportParams, projectFilters, type ReportFilters } from '@/shared/filters';
import type { TileTarget } from '@/shared/kpi';

/**
 * The register opened on what a KPI tile counts: the dashboard's own filters, the project and the tile's status letters
 * or overdue flag travel in the URL (the register reads the same parameters), so no feature imports another.
 */
export function registerHref(projectId: string, filters: ReportFilters, target: TileTarget): string {
  const params = buildReportParams(new URLSearchParams({ project: projectId }), projectFilters(filters));
  if (target.status && target.status.length > 0) params.set('status', target.status.join(','));
  if (target.overdue) params.set('overdue', 'true');
  if (target.lateVsPlan) params.set('lateVsPlan', 'true');
  return `/submittals?${params.toString()}`;
}
