'use client';

import { useQuery } from '@tanstack/react-query';
import type { KpiSummary, LogType, Project } from '@innovo/contracts';
import { queryKeys, useApiClient } from '../api';
import { useCurrentProject } from './current-project';

export interface ReportingResult<T> {
  data: T | undefined;
  project: Project | undefined;
  /** True while the project or the report itself is loading. */
  isLoading: boolean;
  error: Error | null;
  retry: () => void;
}

/** Narrowing for query functions that only run once a project is known (`enabled` guarantees it). */
function known(projectId: string | null): string {
  return projectId ?? '';
}

/**
 * KPI summary of one log of the current project (logs are never combined, D40), exactly as the reporting API computed it
 * (never recomputed here).
 */
export function useKpis(logType: LogType): ReportingResult<KpiSummary> {
  const { projectId, project, isLoading, error, retry } = useCurrentProject();
  const client = useApiClient();
  const filters = { logType };
  const query = useQuery({
    queryKey: queryKeys.kpis(known(projectId), filters),
    queryFn: () => client.getKpis(known(projectId), filters),
    enabled: projectId !== null,
  });
  return {
    data: query.data,
    project,
    isLoading: isLoading || (projectId !== null && query.isPending),
    error: error ?? query.error,
    retry: error ? retry : () => void query.refetch(),
  };
}
