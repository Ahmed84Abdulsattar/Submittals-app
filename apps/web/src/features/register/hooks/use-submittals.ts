'use client';

import type {
  IssuePage,
  RevisionHistory,
  Submittal,
  SubmittalHistory,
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

/** Who had the submittal and for how long, and what later files changed in it, over every revision of its Ref. */
export function useSubmittalHistory(projectId: string, submittalId: string): UseQueryResult<SubmittalHistory> {
  const api = useApiClient();
  return useQuery({
    queryKey: queryKeys.submittalHistory(projectId, submittalId),
    queryFn: () => api.getSubmittalHistory(projectId, submittalId),
  });
}

/** Most issues one submittal can be named in that the drawer lists (one page: a submittal is named in a few at most). */
const SUBMITTAL_ISSUES_PAGE_SIZE = 100;

/** The issues that affect this submittal (company-wide list, found by its reference). */
export function useSubmittalIssues(submittalId: string): UseQueryResult<IssuePage> {
  const api = useApiClient();
  const query = { submittalId, pageSize: SUBMITTAL_ISSUES_PAGE_SIZE };
  return useQuery({ queryKey: queryKeys.issues(query), queryFn: () => api.listIssues(query) });
}
