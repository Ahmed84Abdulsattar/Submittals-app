import { listParam } from '@innovo/contracts';
import type { ReportFilters } from '../filters';
import { registerHref } from '../navigation';
import type { TileTarget } from './tile-target';

/**
 * The register opened on what a figure counts: the page's own filters, with the figure's status letters, flag or bar
 * (a discipline, a category, a building) on top. One project, or every project when `projectId` is null (D49). The
 * register shows exactly as many rows as the figure says (contract test "every figure opens its rows"). `openId` opens the
 * drawer of one of those rows.
 */
export function figureHref(projectId: string | null, filters: ReportFilters, target: TileTarget, openId?: string): string {
  const { status, overdue, lateVsPlan, overdueMin, overdueMax, ...bar } = target;
  const more: Record<string, string> = {};
  if (status && status.length > 0) more.status = listParam(status);
  if (overdue) more.overdue = 'true';
  if (lateVsPlan) more.lateVsPlan = 'true';
  if (overdueMin) more.overdueMin = String(overdueMin);
  if (overdueMax) more.overdueMax = String(overdueMax);
  return registerHref({ projectId, filters: { ...filters, ...bar }, more, openId: openId ?? null });
}
