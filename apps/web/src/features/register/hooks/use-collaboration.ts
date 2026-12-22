'use client';

import type { Attachment, AttachmentList, SubmittalComment, SubmittalCommentPage } from '@innovo/contracts';
import {
  useQuery,
  useQueryClient,
  type UseMutationResult,
  type UseQueryResult,
} from '@tanstack/react-query';
import { queryKeys, useApiClient, useSingleMutation } from '@/shared/api';

/** App-only comments and attachments: always allowed, even with the corrections kill switch off. */
export function useComments(projectId: string, submittalId: string): UseQueryResult<SubmittalCommentPage> {
  const api = useApiClient();
  return useQuery({
    queryKey: queryKeys.comments(projectId, submittalId),
    queryFn: () => api.listComments(projectId, submittalId),
  });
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
