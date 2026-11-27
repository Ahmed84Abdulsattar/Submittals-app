'use client';

import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type {
  FileAction,
  FileListQuery,
  ReviewDecisionRequest,
  ReviewRowListQuery,
} from '@innovo/contracts';
import { queryKeys, useApiClient } from '@/shared/api';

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

/** Confirm / refuse a WAITING file: its latest run, through the existing routes. */
export function useDecideWaitingFile(projectId: string) {
  const client = useApiClient();
  const queryClient = useQueryClient();
  const settle = () => queryClient.invalidateQueries();
  const confirm = useMutation({
    mutationFn: (runId: string) => client.confirmSyncRun(projectId, runId),
    onSettled: settle,
  });
  const reject = useMutation({
    mutationFn: (runId: string) => client.rejectSyncRun(projectId, runId),
    onSettled: settle,
  });
  return { confirm, reject };
}

export function useUploaders() {
  const client = useApiClient();
  return useQuery({
    queryKey: queryKeys.users(),
    queryFn: () => client.listUsers(),
    select: (list) => list.items.map((u) => ({ value: u.id, label: u.name })),
  });
}
