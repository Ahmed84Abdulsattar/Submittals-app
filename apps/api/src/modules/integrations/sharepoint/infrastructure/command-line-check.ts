import type { SharePointConfig } from '../../../../platform/config';
import { CheckSharePointConnection } from '../application/check-connection.use-case';
import { buildSharePointAdapters } from './build-adapters';
import { defaultFetch } from './default-fetch';
import type { FetchLike } from './graph/graph-http';
import { MemoryStateStore } from './memory-state.store';

/**
 * The connection check without Nest or a database, for `node dist/sharepoint-check.js` (D58). App mode only: delegated
 * mode keeps its sign-in in the database, so it is checked from the admin endpoint instead. Returns a reason when it
 * cannot run.
 */
export function commandLineSharePointCheck(
  config: SharePointConfig,
  fetcher: FetchLike = defaultFetch,
): CheckSharePointConnection | { readonly refused: string } {
  if (config.enabled && config.auth === 'delegated')
    return { refused: 'SHAREPOINT_AUTH=delegated: run the check as an admin with POST /api/integrations/sharepoint/check.' };
  const adapters = buildSharePointAdapters(config, new MemoryStateStore(), fetcher);
  return new CheckSharePointConnection(adapters.probe);
}
