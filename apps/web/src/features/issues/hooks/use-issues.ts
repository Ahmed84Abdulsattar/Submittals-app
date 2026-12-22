'use client';

import { keepPreviousData, useIsMutating, useQuery, useQueryClient } from '@tanstack/react-query';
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

/**
 * Every issue list and count is stale after a write, and so are the issues and the checklist of an open month draft.
 * Read again in the background: the drawer closes (or shows the new status) as soon as the save has answered.
 */
function useRefreshIssues() {
  const queryClient = useQueryClient();
  return () => {
    void queryClient.invalidateQueries({ queryKey: queryKeys.issuesAll() });
    void queryClient.invalidateQueries({ predicate: ({ queryKey }) => queryKeys.isMonthReport(queryKey) });
  };
}

/** Every write of an issue carries this key, so the drawer knows when any of its saves is on its way. */
const SAVE_KEY = ['issues', 'save'] as const;

/** A save of an issue (the form, or a Close / Reopen) is on its way: the other buttons wait, the drawer stays open. */
export function useIssueSaving(): boolean {
  return useIsMutating({ mutationKey: SAVE_KEY }) > 0;
}

interface UpdateVariables {
  issueId: string;
  input: IssueUpdate;
}

export function useUpdateIssue() {
  const client = useApiClient();
  const refresh = useRefreshIssues();
  return useSingleMutation({
    mutationKey: SAVE_KEY,
    mutationFn: ({ issueId, input }: UpdateVariables) => client.updateIssue(issueId, input),
    onSuccess: refresh,
  });
}

export function useCreateIssue() {
  const client = useApiClient();
  const refresh = useRefreshIssues();
  return useSingleMutation({
    mutationKey: SAVE_KEY,
    mutationFn: (input: IssueCreate) => client.createIssue(input),
    onSuccess: refresh,
  });
}
