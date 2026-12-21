'use client';

import { useQueryClient, type Query } from '@tanstack/react-query';
import { useCallback, useSyncExternalStore } from 'react';
import { Button } from '@innovo/ui';
import { isServiceBusy } from '../api';
import { filterMessages as text } from './messages';

/** The filter-list queries on screen: `[projectId | 'portfolio', 'filter-options', logType]` (query-keys.ts). */
const isOnScreenOptions = (query: Query): boolean => query.queryKey[1] === 'filter-options' && query.isActive();

type Failure = 'busy' | 'failed' | null;

/** Busy or failed when a filter-list query on screen ended in an error (after its retries), else null. */
function failureOf(queries: readonly Query[]): Failure {
  const failed = queries.find((q) => q.state.status === 'error' && q.state.fetchStatus === 'idle');
  if (!failed) return null;
  return isServiceBusy(failed.state.error) ? 'busy' : 'failed';
}

function useOptionsFailure(): { failure: Failure; retry: () => void } {
  const client = useQueryClient();
  const cache = client.getQueryCache();
  const subscribe = useCallback((notify: () => void) => cache.subscribe(notify), [cache]);
  const failure = useSyncExternalStore(
    subscribe,
    () => failureOf(cache.findAll({ predicate: isOnScreenOptions })),
    () => null,
  );
  const retry = () => void client.refetchQueries({ predicate: isOnScreenOptions });
  return { failure, retry };
}

/**
 * The filter lists could not load (503 SERVICE_BUSY while the register index rebuilds, or another failure, after the
 * automatic retries): a one-line note with Retry under the filter row, so the empty lists are explained. The live
 * region is always there, so the note is announced when it appears.
 */
export function FilterOptionsNotice() {
  const { failure, retry } = useOptionsFailure();
  return (
    <div role="status">
      {failure && (
        <p className="m-0 flex flex-wrap items-center gap-x-3 gap-y-1 pt-2 text-sm text-fg-muted">
          <span className="min-w-0">{failure === 'busy' ? text.optionsBusy : text.optionsFailed}</span>
          <Button variant="secondary" size="sm" onClick={retry}>
            {text.optionsRetry}
          </Button>
        </p>
      )}
    </div>
  );
}
