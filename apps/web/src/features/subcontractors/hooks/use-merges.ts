'use client';

import { useQuery, useQueryClient } from '@tanstack/react-query';
import { LOG_TYPES, type CreateSubcontractorMerge } from '@innovo/contracts';
import type { ComboboxOption } from '@innovo/ui';
import { ApiError, queryKeys, useApiClient, useSingleMutation, type ApiClient } from '@/shared/api';
import { NO_SUBCONTRACTOR_KEY } from '../lib/register-link';

export function useMerges(enabled: boolean) {
  const client = useApiClient();
  return useQuery({ queryKey: queryKeys.subcontractorMerges(), queryFn: () => client.listSubcontractorMerges(), enabled });
}

/** Every subcontractor of the three logs once. One log after the other: these are heavy requests for the server. */
async function loadNames(client: ApiClient): Promise<ComboboxOption[]> {
  const names = new Map<string, ComboboxOption>();
  for (const logType of LOG_TYPES) {
    const { items } = await client.listSubcontractors({ logType });
    for (const { key, name, aliases } of items)
      if (key !== NO_SUBCONTRACTOR_KEY && !names.has(key)) names.set(key, { value: key, label: name, keywords: aliases });
  }
  return [...names.values()].sort((a, b) => a.label.localeCompare(b.label));
}

export function useSubcontractorNames() {
  const client = useApiClient();
  return useQuery({ queryKey: queryKeys.subcontractorNames(), queryFn: () => loadNames(client) });
}

/** After a merge or an undo any figure, filter value or list can differ: everything on screen is asked again. */
function useRefreshAll() {
  const queryClient = useQueryClient();
  return () => queryClient.invalidateQueries();
}

export function useMergeNames() {
  const client = useApiClient();
  const refresh = useRefreshAll();
  return useSingleMutation({ mutationFn: (input: CreateSubcontractorMerge) => client.mergeSubcontractors(input), onSuccess: refresh });
}

export function useUndoMerge() {
  const client = useApiClient();
  const refresh = useRefreshAll();
  return useSingleMutation({
    mutationFn: ({ mergeId, reason }: { mergeId: string; reason: string }) => client.undoSubcontractorMerge(mergeId, reason),
    onSuccess: refresh,
  });
}

/** The server's own sentence for a refusal (the names already count as one, another merge is in the way). */
export function refusalOf(error: unknown, fallback: string): string {
  return error instanceof ApiError && [400, 403, 404, 409].includes(error.status) ? error.reason.message : fallback;
}
