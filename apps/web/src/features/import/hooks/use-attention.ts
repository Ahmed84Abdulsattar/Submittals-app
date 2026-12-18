'use client';

import { useQuery, useQueryClient } from '@tanstack/react-query';
import { queryKeys, useApiClient, useSingleMutation } from '@/shared/api';

/** The Import hub: waiting syncs, rows to review and the last five files (GET /imports/attention). */
export function useImportAttention(enabled: boolean) {
  const client = useApiClient();
  return useQuery({
    queryKey: queryKeys.importAttention(),
    queryFn: () => client.getImportAttention(),
    enabled,
  });
}

/** D62: ended months an admin has not closed yet, over every ACTIVE project (instead of the reminder e-mail). */
export function useMonthsAwaitingClose(enabled: boolean) {
  const client = useApiClient();
  return useQuery({
    queryKey: queryKeys.monthsAwaitingClose(),
    queryFn: () => client.listMonthsAwaitingClose(),
    enabled,
  });
}

/** Deletes a refused SharePoint file that names no project. `onDeleted` runs before the list is read again without it. */
export function useDeleteUnmatchedFile(onDeleted: () => void) {
  const client = useApiClient();
  const queryClient = useQueryClient();
  return useSingleMutation({
    mutationFn: (fileId: string) => client.runFileAction(fileId, 'DELETE'),
    onSuccess: onDeleted,
    onSettled: () => queryClient.invalidateQueries({ queryKey: queryKeys.filesAll() }),
  });
}
