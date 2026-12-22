'use client';

import { useMutation } from '@tanstack/react-query';
import type { CommitImport } from '@innovo/contracts';
import { useApiClient, useInvalidateAllData, useSingleMutation } from '@/shared/api';

/**
 * Reads a file and reports what an import would do. Nothing is written, and the file picked last must win, so this one
 * takes every call (a guard would drop the second file and leave the dialog waiting for it).
 */
export function useAnalyseUpload() {
  const client = useApiClient();
  return useMutation({ mutationFn: (file: File) => client.analyseUpload(file) });
}

/**
 * Imports an analysed upload. It may create a project, so every data query is refreshed (in the background, the dialog
 * shows the result at once), and a double click sends it once.
 */
export function useCommitImport() {
  const client = useApiClient();
  const refresh = useInvalidateAllData();
  return useSingleMutation({
    mutationFn: ({ uploadId, input }: { uploadId: string; input: CommitImport }) => client.commitImport(uploadId, input),
    onSettled: refresh,
  });
}
