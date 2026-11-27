'use client';

import { useQuery } from '@tanstack/react-query';
import { ApiError, queryKeys, useApiClient } from '../api';

export const isUnauthenticated = (error: unknown): boolean =>
  error instanceof ApiError && error.status === 401;

/**
 * The signed-in user (GET /me). A 401 is an answer, not a failure to retry: `unauthenticated` is true and the
 * AuthGate sends the visitor to /login. Other failures retry once and surface in `error`.
 */
export function useMe() {
  const client = useApiClient();
  const query = useQuery({
    queryKey: queryKeys.me(),
    queryFn: () => client.getMe(),
    retry: (count, error) => !isUnauthenticated(error) && count < 1,
  });
  return {
    me: query.data,
    isLoading: query.isPending,
    unauthenticated: isUnauthenticated(query.error),
    error: isUnauthenticated(query.error) ? null : query.error,
    refetch: query.refetch,
  };
}
