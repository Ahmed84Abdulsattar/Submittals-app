'use client';

import { keepPreviousData, useMutation, useQuery } from '@tanstack/react-query';
import type {
  FileAction,
  FileListQuery,
  ReviewDecisionRequest,
  ReviewRowListQuery,
  UserList,
} from '@innovo/contracts';
import { queryKeys, useApiClient, useInvalidateAllData, useSingleMutation } from '@/shared/api';
import { useUsers } from '@/shared/users';

export function useFiles(query: FileListQuery) {
  const client = useApiClient();
  return useQuery({
    queryKey: queryKeys.files(query),
    queryFn: () => client.listFiles(query),
    placeholderData: keepPreviousData,
  });
}

export function useFile(fileId: string) {
  const client = useApiClient();
  return useQuery({ queryKey: queryKeys.file(fileId), queryFn: () => client.getFile(fileId) });
}

/** What an action would do, fetched when its confirm dialog opens (never cached: the answer changes with every import). */
export function useFileActionPreview(fileId: string, action: FileAction) {
  const client = useApiClient();
  return useQuery({
    queryKey: queryKeys.filePreview(fileId, action),
    queryFn: () => client.previewFileAction(fileId, action),
    gcTime: 0,
    staleTime: 0,
  });
}

/**
 * A file action changes dashboards, registers and projects, so every data query is refreshed (in the background). Sent
 * once: a second undo or delete of the same file is refused and would show a failure after the success.
 */
export function useFileAction(fileId: string, action: FileAction) {
  const client = useApiClient();
  const refresh = useInvalidateAllData();
  return useSingleMutation({
    mutationFn: () => client.runFileAction(fileId, action),
    onSettled: refresh,
  });
}

/** Rows held for review: one file (`fileId`) or every file, filtered by the query. */
export function useReviewRows(fileId: string | null, query: Omit<ReviewRowListQuery, 'fileId'>) {
  const client = useApiClient();
  return useQuery({
    queryKey:
      fileId === null ? queryKeys.reviewRows(query) : queryKeys.fileReviewRows(fileId, query),
    queryFn: () =>
      fileId === null ? client.listReviewRows(query) : client.listFileReviewRows(fileId, query),
    placeholderData: keepPreviousData,
  });
}

/**
 * A decision on held rows changes the file and the project's data: every data query is refreshed in the background.
 * Deliberately NOT single-flight (useSingleMutation): use-deferred-decisions flushes several undo-toast decisions at
 * once through mutateAsync, and a lock would silently drop every decision after the first.
 */
export function useDecideRows() {
  const client = useApiClient();
  const refresh = useInvalidateAllData();
  return useMutation({
    mutationFn: (request: ReviewDecisionRequest) => client.decideReviewRows(request),
    onSettled: refresh,
  });
}

const uploadersOf = (list: UserList) => list.items.map((u) => ({ value: u.id, label: u.name }));

/** The people of the "uploaded by" filter. */
export const useUploaders = () => useUsers(uploadersOf);
