'use client';

import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/react-query';
import type { IssueCreate, IssueListQuery, IssueType, IssueUpdate } from '@innovo/contracts';
import { queryKeys, useApiClient, useSingleMutation } from '@/shared/api';

/** Issues are company-wide (D46): one list per sheet and query, not scoped by a project. */
export function useIssues(query: IssueListQuery) {
  const client = useApiClient();
  return useQuery({
    queryKey: queryKeys.issues(query),
    queryFn: () => client.listIssues(query),
    placeholderData: keepPreviousData,
  });
}

/** Open and closed issues per category of a whole sheet (refreshed with the lists after a write). */
export function useIssueCategories(type: IssueType) {
  const client = useApiClient();
  return useQuery({
    queryKey: queryKeys.issueCategories(type),
    queryFn: () => client.listIssueCategories(type),
  });
}

/** Every issue list and count is stale after a write, and so are the issues and the checklist of an open month draft. */
function useRefreshIssues() {
  const queryClient = useQueryClient();
  return () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: queryKeys.issuesAll() }),
      queryClient.invalidateQueries({ predicate: ({ queryKey }) => queryKeys.isMonthReport(queryKey) }),
    ]);
}

interface UpdateVariables {
  issueId: string;
  input: IssueUpdate;
}

export function useUpdateIssue() {
  const client = useApiClient();
  const refresh = useRefreshIssues();
  return useSingleMutation({
    mutationFn: ({ issueId, input }: UpdateVariables) => client.updateIssue(issueId, input),
    onSuccess: refresh,
  });
}

export function useCreateIssue() {
  const client = useApiClient();
  const refresh = useRefreshIssues();
  return useSingleMutation({
    mutationFn: (input: IssueCreate) => client.createIssue(input),
    onSuccess: refresh,
  });
}
