'use client';

import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type {
  FileAction,
  FileListQuery,
  ReviewDecisionRequest,
  ReviewRowListQuery,
  UserList,
} from '@innovo/contracts';
import { queryKeys, useApiClient } from '@/shared/api';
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

/** A file action changes dashboards, registers and projects, so the whole cache is refreshed. */
export function useFileAction(fileId: string, action: FileAction) {
  const client = useApiClient();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => client.runFileAction(fileId, action),
    onSettled: () => queryClient.invalidateQueries(),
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

export function useDecideRows() {
  const client = useApiClient();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (request: ReviewDecisionRequest) => client.decideReviewRows(request),
    onSettled: () => queryClient.invalidateQueries(),
  });
}

const uploadersOf = (list: UserList) => list.items.map((u) => ({ value: u.id, label: u.name }));

/** The people of the "uploaded by" filter. */
export const useUploaders = () => useUsers(uploadersOf);
