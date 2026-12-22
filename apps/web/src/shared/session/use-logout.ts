'use client';

import { useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'next/navigation';
import { useApiClient, useSingleMutation } from '../api';
import { clearProjectChoice } from '../filters';
import { LOGIN_PATH } from './routes';

/**
 * Ends the session, forgets every cached answer (the next user must never see this user's data) and goes to /login.
 * The cache is emptied before navigating so the sign-in screen does not mistake the old user for a live session.
 * A second click while the first is on its way sends nothing (the second answer would be a 401 shown as a failure).
 */
export function useLogout() {
  const client = useApiClient();
  const queryClient = useQueryClient();
  const router = useRouter();
  return useSingleMutation({
    mutationFn: () => client.logout(),
    onSuccess: () => {
      queryClient.clear();
      clearProjectChoice(); // the next user must not inherit this user's project
      router.replace(LOGIN_PATH);
    },
  });
}
