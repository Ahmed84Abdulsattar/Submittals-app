'use client';

import type { Project, ProjectSummary, Submittal } from '@innovo/contracts';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { useMemo } from 'react';
import { queryKeys, useApiClient } from '@/shared/api';
import { useProjectOptions } from '@/shared/filters';
import { useProjectsById } from './use-records';

/** What the register lists: one project, or every visible project (All projects, D49). */
export interface RegisterScope {
  /** The project named by `?project=` when it is one the caller can see; null means All projects. */
  projectId: string | null;
  /** The full chosen project (header, settings); null with All projects or while it loads. */
  project: Project | null;
  /** The projects the rows can come from: the chosen one, or every visible ACTIVE project. */
  projectIds: readonly string[];
  /** Code and name of every project the caller can see, from the list: no project has to be loaded to name a row's. */
  names: ReadonlyMap<string, ProjectSummary>;
  /** The caller can see no project at all (first run). */
  empty: boolean;
  isLoading: boolean;
  error: Error | null;
  retry: () => void;
}

/**
 * The register's scope from the URL only: it never picks a project by itself (no remembered choice, no "first project"),
 * so it opens on All projects until the user chooses one (D49). An unknown or hidden project id also means All projects.
 */
export function useRegisterScope(wanted: string | null): RegisterScope {
  const client = useApiClient();
  const list = useProjectOptions(false);
  const id = wanted !== null && list.projects.some((p) => p.id === wanted) ? wanted : null;
  const activeIds = useMemo(
    () => list.projects.filter((p) => p.status === 'ACTIVE').map((p) => p.id),
    [list.projects],
  );
  const detail = useQuery({
    queryKey: queryKeys.project(id ?? ''),
    queryFn: () => client.getProject(id ?? ''),
    enabled: id !== null,
    // The previous project stays on screen while the next loads, so the filters do not vanish under the user.
    placeholderData: keepPreviousData,
  });
  const names = useMemo(() => new Map(list.projects.map((p) => [p.id, p] as const)), [list.projects]);
  const refetchDetail = detail.refetch;
  return {
    projectId: id,
    project: id === null ? null : (detail.data ?? null),
    projectIds: id === null ? activeIds : [id],
    names,
    empty: !list.isLoading && list.error === null && list.projects.length === 0,
    isLoading: list.isLoading || (id !== null && detail.isPending),
    error: list.error ?? (id === null ? null : detail.error),
    retry: () => {
      list.retry();
      if (id !== null) void refetchDetail();
    },
  };
}

/**
 * The full projects the page needs: the chosen one or, with All projects, those of the rows on screen and of the open
 * row, never every project. The first active project is always among them: its status list fills the Status filter when
 * the page has no rows.
 */
export function useRowProjects(scope: RegisterScope, rows: readonly Submittal[], openProjectId: string | null): ReadonlyMap<string, Project> {
  const { projectId, project, projectIds } = scope;
  const first = projectIds.reduce<string | null>((least, id) => (least === null || id < least ? id : least), null);
  const wanted = [first, openProjectId, ...rows.map((r) => r.projectId)].filter((id) => id !== null);
  const loaded = useProjectsById(projectId === null ? wanted : []);
  const chosen = useMemo(() => new Map(project ? [[project.id, project] as const] : []), [project]);
  return projectId === null ? loaded : chosen;
}
