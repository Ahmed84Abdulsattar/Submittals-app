'use client';

import { useQuery } from '@tanstack/react-query';
import { useApiClient } from './api-provider';

/** Example of the hook pattern every feature follows: one query key, one ApiClient call. */
export function useHealth() {
  const client = useApiClient();
  return useQuery({ queryKey: ['health'], queryFn: () => client.health() });
}
