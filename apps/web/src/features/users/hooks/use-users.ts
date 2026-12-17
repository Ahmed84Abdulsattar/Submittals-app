'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { CreateUser, UpdateUser } from '@innovo/contracts';
import { queryKeys, useApiClient, useSingleMutation } from '@/shared/api';

export function useUsers() {
  const client = useApiClient();
  return useQuery({ queryKey: queryKeys.users(), queryFn: () => client.listUsers() });
}

/** The e-mail domain new accounts must use (ALLOWED_EMAIL_DOMAIN). */
export function useAppConfig() {
  const client = useApiClient();
  return useQuery({ queryKey: queryKeys.appConfig(), queryFn: () => client.getAppConfig() });
}

/** Every project, for the membership choice. */
export function useProjectOptions(enabled: boolean) {
  const client = useApiClient();
  return useQuery({
    queryKey: queryKeys.projects(),
    queryFn: () => client.listProjects(),
    enabled,
  });
}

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

export function useUpdateUser() {
  const client = useApiClient();
  const refresh = useRefreshUsers();
  return useMutation({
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
