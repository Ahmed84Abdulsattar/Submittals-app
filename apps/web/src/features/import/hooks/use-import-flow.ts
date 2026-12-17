'use client';

import { useMutation, useQueryClient } from '@tanstack/react-query';
import type { CommitImport } from '@innovo/contracts';
import { useApiClient, useSingleMutation } from '@/shared/api';

/**
 * Reads a file and reports what an import would do. Nothing is written, and the file picked last must win, so this one
 * takes every call (a guard would drop the second file and leave the dialog waiting for it).
 */
export function useAnalyseUpload() {
  const client = useApiClient();
  return useMutation({ mutationFn: (file: File) => client.analyseUpload(file) });
}

/** Imports an analysed upload. It may create a project, so every query is refreshed, and a double click sends it once. */
export function useCommitImport() {
  const client = useApiClient();
  const queryClient = useQueryClient();
  return useSingleMutation({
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
