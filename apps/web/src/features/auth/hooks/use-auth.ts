'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { ChangePassword, Login } from '@innovo/contracts';
import { queryKeys, useApiClient } from '@/shared/api';

/** Signs in; the new session is cached as `me` and every other cached answer is refetched for the new user. */
export function useLogin() {
  const client = useApiClient();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: Login) => client.login(input),
    onSuccess: async (me) => {
      queryClient.setQueryData(queryKeys.me(), me);
      await queryClient.invalidateQueries({
        predicate: (query) => query.queryKey[0] !== queryKeys.me()[0],
      });
    },
  });
}

/** After a change the `mustChangePassword` flag is cleared, so `me` is read again. */
export function useChangePassword() {
  const client = useApiClient();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: ChangePassword) => client.changePassword(input),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: queryKeys.me() }),
  });
}

/**
 * Demo logins for the sign-in page (mock API only). A live build never asks (D58: the literal check is constant there, so
 * the "Demo accounts" disclosure can never render, whatever an API answers). A failure just hides them.
 */
export function useDemoAccounts() {
  const client = useApiClient();
  return useQuery({
    queryKey: ['demo-accounts'],
    queryFn: () => client.demoAccounts(),
    enabled: process.env.NEXT_PUBLIC_API_MODE !== 'live',
    retry: false,
    staleTime: Infinity,
  });
}
