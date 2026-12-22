'use client';

import type { Attachment, AttachmentList, SubmittalComment } from '@innovo/contracts';
import {
  useInfiniteQuery,
  useQuery,
  useQueryClient,
  type UseMutationResult,
  type UseQueryResult,
} from '@tanstack/react-query';
import { useMemo } from 'react';
import { queryKeys, useApiClient, useSingleMutation } from '@/shared/api';

/** How many comments one request brings: the latest ones first, then as many older ones per "Show older comments". */
export const COMMENTS_PAGE_SIZE = 50;

/**
 * App-only comments and attachments: always allowed, even with the corrections kill switch off.
 * The comments of a row, latest first by page: page 1 is the newest ones (a comment just posted is among them after
 * the refetch), each further page the ones before. `comments` is everything loaded so far in reading order, oldest
 * to newest; `total` counts every comment of the row.
 */
export function useComments(projectId: string, submittalId: string) {
  const api = useApiClient();
  const query = useInfiniteQuery({
    queryKey: queryKeys.comments(projectId, submittalId),
    queryFn: ({ pageParam }) => api.listComments(projectId, submittalId, { page: pageParam, pageSize: COMMENTS_PAGE_SIZE }),
    initialPageParam: 1,
    getNextPageParam: (last) => (last.page < last.totalPages ? last.page + 1 : undefined),
  });
  const comments = useMemo(() => threadOf(query.data?.pages ?? []), [query.data]);
  return { ...query, comments, total: query.data?.pages[0]?.total ?? 0 };
}

/**
 * The loaded pages as one thread: the oldest page on top, each page oldest to newest. A comment posted while older
 * pages were being read moves the page borders by one, so a comment met twice is kept once.
 */
function threadOf(pages: readonly { items: readonly SubmittalComment[] }[]): SubmittalComment[] {
  const byId = new Map<string, SubmittalComment>();
  for (const page of [...pages].reverse()) for (const comment of page.items) if (!byId.has(comment.id)) byId.set(comment.id, comment);
  return [...byId.values()];
}

export function useAddComment(
  projectId: string,
  submittalId: string,
): UseMutationResult<SubmittalComment, Error, string> {
  const api = useApiClient();
  const queryClient = useQueryClient();
  return useSingleMutation({
    mutationFn: (body) => api.addComment(projectId, submittalId, { body }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: queryKeys.comments(projectId, submittalId) }),
  });
}

export function useAttachments(projectId: string, submittalId: string): UseQueryResult<AttachmentList> {
  const api = useApiClient();
  return useQuery({
    queryKey: queryKeys.attachments(projectId, submittalId),
    queryFn: () => api.listAttachments(projectId, submittalId),
  });
}

export function useUploadAttachment(
  projectId: string,
  submittalId: string,
): UseMutationResult<Attachment, Error, File> {
  const api = useApiClient();
  const queryClient = useQueryClient();
  return useSingleMutation({
    mutationFn: (file) => api.uploadAttachment(projectId, submittalId, file),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: queryKeys.attachments(projectId, submittalId) }),
  });
}

export function useDeleteAttachment(
  projectId: string,
  submittalId: string,
): UseMutationResult<void, Error, string> {
  const api = useApiClient();
  const queryClient = useQueryClient();
  // Once per click: the second delete of the same file answers 404, a failure shown after the success.
  return useSingleMutation({
    mutationFn: (attachmentId) => api.deleteAttachment(projectId, submittalId, attachmentId),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: queryKeys.attachments(projectId, submittalId) }),
  });
}

/** Fetches the file through the API client (never a raw link) and hands the blob to the caller to save; once per click. */
export function useDownloadAttachment(
  projectId: string,
  submittalId: string,
): UseMutationResult<Blob, Error, string> {
  const api = useApiClient();
  return useSingleMutation({
    mutationFn: (attachmentId) => api.downloadAttachment(projectId, submittalId, attachmentId),
  });
}
