'use client';

import { MutationCache, QueryCache, QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { createContext, useContext, useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import { MissingProviderError } from '../errors';
import { ignoreCancelledRejections, withSignal } from './abort';
import type { ApiClient } from './api-client';
import { createApiClient } from './create-api-client';
import { queryKeys } from './query-keys';
import { announceSessionEnded, sessionEndOf } from './session-end';

const ApiClientContext = createContext<ApiClient | null>(null);

/** The one call the cache needs to end a session whose CSRF token went stale. */
type SignOut = Pick<ApiClient, 'logout'>;

/**
 * A session that ended on the server (idle timeout, disabled account, password reset) answers 401 UNAUTHENTICATED to
 * whatever the user does next. Refetching `me` turns that into the same state as a first visit: the AuthGate sends the
 * visitor to the login page. A wrong password at login is 401 INVALID_CREDENTIALS and is not a session expiry.
 * A 403 CSRF_TOKEN_INVALID (API restarted with a new SESSION_SECRET) ends the session the same way, after signing out,
 * because `me` would still answer. A 403 FORBIDDEN for a missing permission changes nothing here.
 */
export function createQueryClient(api?: SignOut): QueryClient {
  const client: QueryClient = new QueryClient({
    queryCache: new QueryCache({
      // The `me` query itself answers 401 for a signed-out visitor: that is its normal answer, never a reason to refetch it.
      onError: (error, query) => {
        if (query.queryKey[0] !== queryKeys.me()[0]) endSession(client, error, api);
      },
    }),
    mutationCache: new MutationCache({ onError: (error) => endSession(client, error, api) }),
    // D52: the figures change only with a sync or a correction (whose mutations invalidate them), so coming back to the
    // tab does not refetch every query on screen (each KPI answer evaluates whole projects); pages still refetch stale
    // data on mount, and the sync screens poll on their own.
    defaultOptions: {
      queries: {
        staleTime: 60_000,
        retry: 1,
        refetchOnWindowFocus: false,
        // COMPAT-F2: every queryFn runs with the query's AbortSignal, so the transport cancels a fetch nobody needs any
        // more (and a cancelled one is not an error). `persister` is TanStack's wrapper around each queryFn call; it
        // stores nothing here. Named network mode: with a persister TanStack would default it to offlineFirst.
        persister: (queryFn, context) => withSignal(context.signal, () => queryFn(context)),
        networkMode: 'online',
      },
    },
  });
  return client;
}

/**
 * True while `me` holds the user of a successful answer. Only then can a 401 / CSRF_TOKEN_INVALID end a session: a
 * signed-out first visit (no `me` data) or a session already ended (`me` refetched into a 401) has nothing to end.
 */
export function isSignedIn(client: QueryClient): boolean {
  const state = client.getQueryState(queryKeys.me());
  return state?.status === 'success' && state.data != null;
}

function endSession(client: QueryClient, error: unknown, api: SignOut | undefined): void {
  const end = sessionEndOf(error);
  if (end === null || !isSignedIn(client)) return;
  announceSessionEnded();
  const refreshMe = () => client.invalidateQueries({ queryKey: queryKeys.me() });
  if (end === 'csrf' && api !== undefined)
    void api
      .logout()
      .catch(() => undefined)
      .then(refreshMe);
  else void refreshMe();
}

interface ApiProviderProps {
  children: ReactNode;
  /** Override for tests; defaults to the client for NEXT_PUBLIC_API_MODE. */
  client?: ApiClient;
}

/** Provides the ApiClient and the TanStack Query cache to the whole app. */
export function ApiProvider({ children, client }: ApiProviderProps) {
  const [apiClient] = useState(() => client ?? createApiClient());
  const [queryClient] = useState(() => createQueryClient(apiClient));
  useEffect(() => ignoreCancelledRejections(window), []);
  return (
    <ApiClientContext.Provider value={apiClient}>
      <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    </ApiClientContext.Provider>
  );
}

/** For data hooks only (here and in src/features/<name>/api). Components call those hooks. */
export function useApiClient(): ApiClient {
  const client = useContext(ApiClientContext);
  if (client === null) throw new MissingProviderError('ApiProvider');
  return client;
}
