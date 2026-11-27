'use client';

import type { Project } from '@innovo/contracts';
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
  /** Full projects by id (status names, review days, the drawer); fills in as they load. */
  projects: ReadonlyMap<string, Project>;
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
  const everyProject = useProjectsById(id === null ? activeIds : []);
  const project = id === null ? null : (detail.data ?? null);
  const chosen = useMemo(() => new Map(project ? [[project.id, project] as const] : []), [project]);
  const refetchDetail = detail.refetch;
  return {
    projectId: id,
    project,
    projectIds: id === null ? activeIds : [id],
    projects: id === null ? everyProject : chosen,
    empty: !list.isLoading && list.error === null && list.projects.length === 0,
    isLoading: list.isLoading || (id !== null && detail.isPending),
    error: list.error ?? (id === null ? null : detail.error),
    retry: () => {
      list.retry();
      if (id !== null) void refetchDetail();
    },
  };
}
