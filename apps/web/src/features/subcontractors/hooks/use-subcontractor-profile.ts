'use client';

import { keepPreviousData, useQuery, type UseQueryResult } from '@tanstack/react-query';
import type { KpiSummary, SubcontractorProfile, SubcontractorQuery } from '@innovo/contracts';
import { ApiError, queryKeys, useApiClient } from '@/shared/api';
import type { ReportFilters } from '@/shared/filters';

/** The page's own filters: one log and the date range (the subcontractor and the projects are the page itself). */
export function profileQuery(filters: ReportFilters): SubcontractorQuery {
  const { logType, from, to } = filters;
  return { logType, ...(from ? { from } : {}), ...(to ? { to } : {}) };
}

/** Their figures across every project, per project side by side, and their monthly history (D42). */
export function useSubcontractorProfile(key: string, filters: ReportFilters): UseQueryResult<SubcontractorProfile> {
  const client = useApiClient();
  const query = profileQuery(filters);
  return useQuery({
    queryKey: queryKeys.subcontractor(key, query),
    queryFn: () => client.getSubcontractor(key, query),
    // The page stays on screen while another log or date range loads, so the toolbar never jumps away.
    placeholderData: keepPreviousData,
    retry: (count, error) => !isNotFound(error) && count < 2,
  });
}

/**
 * The KPI summary behind the ledger: their rows on the chosen project (the project dashboard's shape), or across every
 * project. The API filters by the subcontractor key, so every spelling of the name counts.
 */
export function useScopeKpis(key: string, filters: ReportFilters, projectId: string | null): UseQueryResult<KpiSummary> {
  const client = useApiClient();
  const scoped = { ...profileQuery(filters), subcontractor: [key] };
  return useQuery({
    queryKey: projectId === null ? queryKeys.portfolioKpis(scoped) : queryKeys.kpis(projectId, scoped),
    queryFn: () => (projectId === null ? client.getPortfolioKpis(scoped) : client.getKpis(projectId, scoped)),
    placeholderData: keepPreviousData,
  });
}

/** A 404 from the API: the key names no subcontractor in this log (or it is the blank `(none)`). */
export function isNotFound(error: unknown): boolean {
  return error instanceof ApiError && error.status === 404;
}
