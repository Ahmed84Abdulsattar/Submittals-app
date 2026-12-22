'use client';

import { useQuery } from '@tanstack/react-query';
import { useApiClient } from './api-provider';
import { queryKeys } from './query-keys';

/** Example of the hook pattern every feature follows: one query key, one ApiClient call. */
export function useHealth() {
  const client = useApiClient();
  return useQuery({ queryKey: queryKeys.health(), queryFn: () => client.health() });
}
