'use client';

import type {
  RevisionHistory,
  Submittal,
  SubmittalListQuery,
  SubmittalPage,
} from '@innovo/contracts';
import { keepPreviousData, useQuery, type UseQueryResult } from '@tanstack/react-query';
import { queryKeys, useApiClient } from '@/shared/api';

/**
 * One page of the register: one project's log, or with `projectId` null every visible project's log (All projects,
 * D49, the portfolio submittals endpoint). The previous page stays on screen while the next one loads.
 */
export function useRegisterRows(projectId: string | null, query: SubmittalListQuery): UseQueryResult<SubmittalPage> {
  const api = useApiClient();
  return useQuery({
    queryKey: projectId === null ? queryKeys.portfolioSubmittals(query) : queryKeys.submittalList(projectId, query),
    queryFn: () => (projectId === null ? api.listPortfolioSubmittals(query) : api.listSubmittals(projectId, query)),
    placeholderData: keepPreviousData,
  });
}

/**
 * The submittal open in the drawer; `submittalId` null means the drawer is closed. `row` (the register row it was
 * opened from) is shown at once while the full record loads, so the drawer head is there from the first frame.
 */
export function useSubmittal(projectId: string, submittalId: string | null, row?: Submittal): UseQueryResult<Submittal> {
  const api = useApiClient();
  return useQuery({
    queryKey: queryKeys.submittal(projectId, submittalId ?? ''),
    queryFn: () => api.getSubmittal(projectId, submittalId ?? ''),
    enabled: submittalId !== null,
    placeholderData: row?.id === submittalId ? row : undefined,
  });
}

/** Every revision that shares the reference of `submittalId`, oldest first. */
export function useRevisions(projectId: string, submittalId: string): UseQueryResult<RevisionHistory> {
  const api = useApiClient();
  return useQuery({
    queryKey: queryKeys.revisions(projectId, submittalId),
    queryFn: () => api.listRevisions(projectId, submittalId),
  });
}
