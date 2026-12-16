'use client';

import { keepPreviousData, useQuery, type UseQueryResult } from '@tanstack/react-query';
import type {
  KpiSummary,
  PortfolioSubmittalQuery,
  SubcontractorLogs,
  SubcontractorProfile,
  SubcontractorQuery,
  SubmittalPage,
} from '@innovo/contracts';
import { ApiError, queryKeys, useApiClient } from '@/shared/api';
import type { ReportFilters } from '@/shared/filters';

/** The page's own filters: one log and the date range (the subcontractor and the projects are the page itself). */
export function profileQuery(filters: ReportFilters): SubcontractorQuery {
  const { logType, from, to } = filters;
  return { logType, ...(from ? { from } : {}), ...(to ? { to } : {}) };
}

/**
 * Their figures across every project, per project side by side, and their monthly history (D42). With a project: the same
 * answer for that project alone, so their place and the whole-log figures are those of the project.
 */
export function useSubcontractorProfile(
  key: string,
  filters: ReportFilters,
  projectId: string | null = null,
): UseQueryResult<SubcontractorProfile> {
  const client = useApiClient();
  const query: SubcontractorQuery = { ...profileQuery(filters), ...(projectId === null ? {} : { projectIds: [projectId] }) };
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

/** Their three logs side by side over every project (each with its own figures, D40). */
export function useSubcontractorLogs(key: string, filters: ReportFilters): UseQueryResult<SubcontractorLogs> {
  const client = useApiClient();
  const { logType, ...query } = profileQuery(filters);
  void logType;
  return useQuery({
    queryKey: queryKeys.subcontractorLogs(key, query),
    queryFn: () => client.getSubcontractorLogs(key, query),
    placeholderData: keepPreviousData,
    retry: (count, error) => !isNotFound(error) && count < 2,
  });
}

/** One short list of their submittals (the API filters and sorts). */
export function useShortList(query: PortfolioSubmittalQuery): UseQueryResult<SubmittalPage> {
  const client = useApiClient();
  return useQuery({
    queryKey: queryKeys.portfolioSubmittals(query),
    queryFn: () => client.listPortfolioSubmittals(query),
    placeholderData: keepPreviousData,
  });
}

/** A 404 from the API: the key names no subcontractor in this log (or it is the blank `(none)`). */
export function isNotFound(error: unknown): boolean {
  return error instanceof ApiError && error.status === 404;
}
