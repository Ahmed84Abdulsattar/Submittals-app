import type { LogType, ProjectAdminRow, ProjectStatus } from '@innovo/contracts';
import type { SortState } from '@innovo/ui';

/** Rows per page of the admin projects table (about 100 projects: two pages). */
export const PROJECTS_PAGE_SIZE = 50;

/** The sortable columns of the projects table. */
export type ProjectSortColumn = 'project' | 'status' | 'submittals' | 'rowsToReview' | 'lastImport' | 'members';

const STATUS_ORDER: Readonly<Record<ProjectStatus, number>> = { ACTIVE: 0, PENDING: 1, ARCHIVED: 2 };

const text = new Intl.Collator('en-GB', { numeric: true, sensitivity: 'base' });

type Compare = (a: ProjectAdminRow, b: ProjectAdminRow) => number;

function comparerOf(column: string, log: LogType): Compare | null {
  switch (column) {
    case 'project':
      return (a, b) => text.compare(a.code, b.code);
    case 'status':
      return (a, b) => STATUS_ORDER[a.status] - STATUS_ORDER[b.status];
    case 'submittals':
      return (a, b) => a.submittals[log] - b.submittals[log];
    case 'rowsToReview':
      return (a, b) => a.rowsToReview - b.rowsToReview;
    case 'lastImport':
      // Never imported sorts before the oldest import.
      return (a, b) => (a.lastImportAt ?? '').localeCompare(b.lastImportAt ?? '');
    case 'members':
      return (a, b) => a.memberCount - b.memberCount;
    default:
      return null;
  }
}

/**
 * The projects in the order of the chosen column (submittals of the log in view, D40); equal values keep the order the
 * API gave. Without a sort, or for an unknown column, the API's order stands.
 */
export function sortProjects(projects: readonly ProjectAdminRow[], sort: SortState | null, log: LogType): ProjectAdminRow[] {
  const compare = sort ? comparerOf(sort.columnId, log) : null;
  if (!sort || !compare) return [...projects];
  const sign = sort.direction === 'asc' ? 1 : -1;
  return projects
    .map((project, index) => ({ project, index }))
    .sort((a, b) => sign * compare(a.project, b.project) || a.index - b.index)
    .map(({ project }) => project);
}

/** One page of the sorted projects; a page past the end shows the last one. */
export function pageOf<Row>(rows: readonly Row[], page: number, size: number = PROJECTS_PAGE_SIZE): { rows: Row[]; page: number } {
  const last = Math.max(1, Math.ceil(rows.length / size));
  const shown = Math.min(Math.max(1, page), last);
  return { rows: rows.slice((shown - 1) * size, shown * size), page: shown };
}
