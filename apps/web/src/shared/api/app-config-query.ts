import type { ApiClient } from './api-client';
import { queryKeys } from './query-keys';

/** The configuration changes only with a new deployment (the business day is worked out from its zone, `useToday`). */
const APP_CONFIG_STALE_MS = 5 * 60_000;

/** GET /app-config: one key, one reader, one staleTime for every screen and the start-up prefetch. */
export const appConfigQuery = (client: Pick<ApiClient, 'getAppConfig'>) => ({
  queryKey: queryKeys.appConfig(),
  queryFn: () => client.getAppConfig(),
  staleTime: APP_CONFIG_STALE_MS,
});
