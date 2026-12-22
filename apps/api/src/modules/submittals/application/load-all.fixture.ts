import { ProjectNotFoundError } from '../domain/errors';
import type { EvaluatedLogs } from './evaluated-logs';
import type { LoadScope, ProjectSettingsReader } from './ports';
import { revisionsOf, viewsOf, type LoadedViews } from './row-view-loader';

/** What the reference load reads through: the same evaluated logs and project settings as the production path. */
export interface LoadAllSource {
  readonly logs: EvaluatedLogs;
  readonly projects: ProjectSettingsReader;
}

/**
 * Every asked project's rows loaded together, in ONE batched read of their logs, in the order of `projectIds`: how
 * portfolio answers were computed before they went one project at a time (`RowViewLoader.eachProject`). The
 * equivalence tests compare the production answers with it. An unknown project answers ProjectNotFound.
 */
export async function loadAll(source: LoadAllSource, projectIds: readonly string[], scope: LoadScope): Promise<LoadedViews[]> {
  const ids = [...new Set(projectIds)];
  if (ids.length === 0) return [];
  const [versions, found] = await Promise.all([source.logs.versionsOf(ids), source.projects.getMany(ids)]);
  const byId = new Map(found.map((p) => [p.id, p] as const));
  const unknown = ids.find((id) => !byId.has(id));
  if (unknown !== undefined) throw new ProjectNotFoundError(unknown);
  const projects = ids.flatMap((id) => byId.get(id) ?? []);
  const logsOf = await source.logs.of(projects, versions, scope.logType);
  return projects.map((project) => {
    const logs = logsOf.get(project.id) ?? [];
    return { project, views: viewsOf(logs, scope), revisions: revisionsOf(logs) };
  });
}
