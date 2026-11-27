import type { Project, Submittal } from '@innovo/contracts';

/**
 * The rows of one page in project groups, like Files: each project's rows together, projects in the order they first
 * appear on the page, the server's sort kept inside a group. Only the page is regrouped (paging stays on the server).
 */
export function groupRowsByProject(rows: readonly Submittal[]): Submittal[] {
  const order = new Map<string, number>();
  for (const row of rows) if (!order.has(row.projectId)) order.set(row.projectId, order.size);
  return rows
    .map((row, index) => ({ row, index }))
    .sort((a, b) => (order.get(a.row.projectId) ?? 0) - (order.get(b.row.projectId) ?? 0) || a.index - b.index)
    .map(({ row }) => row);
}

/** "i125 Marina Heights": the group header of a project's rows (an ellipsis until the project has loaded). */
export function projectGroupOf(projects: ReadonlyMap<string, Project>) {
  return (row: Submittal): { id: string; label: string } => {
    const project = projects.get(row.projectId);
    return { id: row.projectId, label: project ? `${project.code} ${project.name}` : '…' };
  };
}

/** One project in view: its scope names it, so the rows need no project header. */
export function isSingleProject(projectIds: readonly string[] | undefined): boolean {
  return projectIds?.length === 1;
}
