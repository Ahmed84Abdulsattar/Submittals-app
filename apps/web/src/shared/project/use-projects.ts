'use client';

import { useQuery } from '@tanstack/react-query';
import { queryKeys, useApiClient } from '../api';

/**
 * Every project the caller may see, asked once and shared: the side panel, the scope bar, the link notice, the command
 * palette and the project pickers all read this one answer. `enabled` false asks nothing (e.g. nobody signed in).
 */
// Its key, queryKeys.visibleProjects(), sits under the projects prefix (invalidating queryKeys.projects() refreshes it)
// and is the same key the sign-in prefetch fills, so a hard load asks for the list once.
export function useProjects(enabled = true) {
  const client = useApiClient();
  return useQuery({ queryKey: queryKeys.visibleProjects(), queryFn: () => client.listProjects(), enabled });
}
