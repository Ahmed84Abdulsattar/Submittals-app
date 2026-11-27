'use client';

import { keepPreviousData, useQuery } from '@tanstack/react-query';
import type { KpiSummary, Project } from '@innovo/contracts';
import { queryKeys, useApiClient } from '@/shared/api';
import { projectFilters, type ReportFilters } from '@/shared/filters';

export interface DashboardData {
  kpis: KpiSummary | undefined;
  isLoading: boolean;
  /** A filter changed and the new figures are on their way: the previous ones stay on screen (dimmed) so charts morph. */
  refreshing: boolean;
  error: Error | null;
  retry: () => void;
}

/**
 * KPIs of every active project (or the chosen ones), exactly as the reporting API computed them. A filter change keeps
 * the previous figures until the new ones arrive (v4 14.4.5: charts morph, the entrance never replays).
 */
export function usePortfolioKpis(filters: ReportFilters): DashboardData {
  const client = useApiClient();
  const query = useQuery({
    queryKey: queryKeys.portfolioKpis(filters),
    queryFn: () => client.getPortfolioKpis(filters),
    placeholderData: keepPreviousData,
  });
  return {
    kpis: query.data,
    isLoading: query.isPending,
    refreshing: query.isPlaceholderData && query.isFetching,
    error: query.error,
    retry: () => void query.refetch(),
  };
}

/**
 * KPIs of one project with the page's filters. Waits until the project id is known. D55: on a project switch the
 * previous project's figures stay too, dimmed and `aria-busy` (`refreshing`), so the page never blanks to a skeleton;
 * the new project's name is in the header at once and its figures replace the dimmed ones when they arrive.
 */
export function useProjectKpis(projectId: string | null, filters: ReportFilters): DashboardData {
  const client = useApiClient();
  const scoped = projectFilters(filters);
  const query = useQuery({
    queryKey: queryKeys.kpis(projectId ?? '', scoped),
    queryFn: () => client.getKpis(projectId ?? '', scoped),
    enabled: projectId !== null,
    placeholderData: keepPreviousData,
  });
  return {
    kpis: query.data,
    isLoading: projectId !== null && query.isPending,
    refreshing: query.isPlaceholderData && query.isFetching,
    error: query.error,
    retry: () => void query.refetch(),
  };
}

/** The project's settings (status codes for the chart colours, rejection target). */
export function useProjectDetail(projectId: string | null): Project | undefined {
  const client = useApiClient();
  return useQuery({
    queryKey: queryKeys.project(projectId ?? ''),
    queryFn: () => client.getProject(projectId ?? ''),
    enabled: projectId !== null,
  }).data;
}
