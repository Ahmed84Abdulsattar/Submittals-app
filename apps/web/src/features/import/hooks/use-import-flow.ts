'use client';

import { useMutation, useQueryClient } from '@tanstack/react-query';
import type { CommitImport } from '@innovo/contracts';
import { useApiClient } from '@/shared/api';

/** Reads a file and reports what an import would do. Nothing is written. */
export function useAnalyseUpload() {
  const client = useApiClient();
  return useMutation({ mutationFn: (file: File) => client.analyseUpload(file) });
}

/** Imports an analysed upload. It may create a project, so every query is refreshed. */
export function useCommitImport() {
  const client = useApiClient();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ uploadId, input }: { uploadId: string; input: CommitImport }) => client.commitImport(uploadId, input),
    onSettled: () => queryClient.invalidateQueries(),
  });
}

/** Admin: undo an applied import (the previous file's data comes back). */
export function useUndoImport(projectId: string) {
  const client = useApiClient();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (runId: string) => client.undoImport(projectId, runId),
    onSettled: () => queryClient.invalidateQueries(),
  });
}

/** Admin: delete an uploaded file that is not the active one. */
export function useDeleteSourceFile(projectId: string) {
  const client = useApiClient();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (fileId: string) => client.deleteSourceFile(projectId, fileId),
    onSettled: () => queryClient.invalidateQueries({ queryKey: [projectId] }),
  });
}
