'use client';

import { useQueryClient } from '@tanstack/react-query';
import { useToast } from '@innovo/ui';
import { useEffect } from 'react';
import { isSignedIn } from './api-provider';
import { SESSION_ENDED_MESSAGE } from './errors';
import { onSessionEnded } from './session-end';

/**
 * Shows one toast when a signed-in session ends (see api-provider) and takes it away as soon as the user is signed in
 * again, so the message never lingers over the app. Mount once, inside the ToastProvider and the ApiProvider.
 */
export function SessionEndedToast(): null {
  const toast = useToast();
  const queryClient = useQueryClient();
  useEffect(() => {
    let shown: string | null = null;
    let signedOut = false; // the announcement comes while `me` still holds the old user; wait for it to go first
    const stopEnded = onSessionEnded(() => {
      if (shown !== null) toast.dismiss(shown);
      shown = toast.show({ tone: 'info', title: SESSION_ENDED_MESSAGE });
      signedOut = false;
    });
    const stopCache = queryClient.getQueryCache().subscribe(() => {
      if (shown === null) return;
      if (!isSignedIn(queryClient)) signedOut = true;
      else if (signedOut) {
        toast.dismiss(shown);
        shown = null;
      }
    });
    return () => {
      stopEnded();
      stopCache();
    };
  }, [toast, queryClient]);
  return null;
}
