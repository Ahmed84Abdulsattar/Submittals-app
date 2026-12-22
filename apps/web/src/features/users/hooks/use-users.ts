'use client';

import { useQueryClient } from '@tanstack/react-query';
import type { CreateUser, UpdateUser } from '@innovo/contracts';
import { queryKeys, useApiClient, useSingleMutation } from '@/shared/api';

/** Account changes also change what `me` and the project lists show for that user, so only the user list is refreshed here. */
function useRefreshUsers() {
  const queryClient = useQueryClient();
  return () => queryClient.invalidateQueries({ queryKey: queryKeys.users() });
}

export function useCreateUser() {
  const client = useApiClient();
  const refresh = useRefreshUsers();
  return useSingleMutation({
    mutationFn: (input: CreateUser) => client.createUser(input),
    gcTime: 0, // the answer holds the temporary password: never keep it in the cache
    onSuccess: refresh,
  });
}

interface UpdateVariables {
  userId: string;
  input: UpdateUser;
}

/** One change at a time: a double click disables or enables once (the row menus wait while one runs). */
export function useUpdateUser() {
  const client = useApiClient();
  const refresh = useRefreshUsers();
  return useSingleMutation({
    mutationFn: ({ userId, input }: UpdateVariables) => client.updateUser(userId, input),
    onSuccess: refresh,
  });
}

export function useResetUserPassword() {
  const client = useApiClient();
  const refresh = useRefreshUsers();
  return useSingleMutation({
    mutationFn: (userId: string) => client.resetUserPassword(userId),
    gcTime: 0, // the answer holds the temporary password: never keep it in the cache
    onSuccess: refresh,
  });
}
