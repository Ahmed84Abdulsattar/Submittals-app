import type { ProjectAdminRow, ProjectStatus } from '@innovo/contracts';
import { matchesText } from '@/shared/search';

export type StatusFilter = 'ALL' | ProjectStatus;
/** No Pending segment: projects need no approval (18 Dec 2026); one left pending from before shows under All. */
export const STATUS_FILTERS: readonly StatusFilter[] = ['ALL', 'ACTIVE', 'ARCHIVED'];

/** How many projects each segment holds, whatever is searched. */
export function statusCounts(projects: readonly ProjectAdminRow[]): Record<StatusFilter, number> {
  const counts: Record<StatusFilter, number> = { ALL: projects.length, ACTIVE: 0, PENDING: 0, ARCHIVED: 0 };
  for (const p of projects) counts[p.status] += 1;
  return counts;
}

/** The projects of one status whose code or name matches, in the order given. */
export function shownProjects(projects: readonly ProjectAdminRow[], status: StatusFilter, search: string): ProjectAdminRow[] {
  return projects.filter((p) => (status === 'ALL' || p.status === status) && matchesText(search, p.code, p.name));
}
