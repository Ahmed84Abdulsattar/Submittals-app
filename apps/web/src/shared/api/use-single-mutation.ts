'use client';

import { useMutation, type UseMutateAsyncFunction, type UseMutationOptions, type UseMutationResult } from '@tanstack/react-query';
import { useCallback, useRef } from 'react';

/** The failure is on the mutation (`isError`, `onError`), as with TanStack's own `mutate`. */
const ignore = (): void => undefined;

/**
 * `useMutation` for everything that creates a record: while one save is under way, another `mutate` does nothing, so a
 * double click or a double Enter stores one record. A button disabled by `isPending` is too late for that: both
 * submits can arrive before React renders it disabled. The lock is taken in the same call as the first submit and let
 * go when the answer is there, so a failed save can be tried again. `mutateAsync` joins the save under way.
 */
export function useSingleMutation<TData = unknown, TError = Error, TVariables = void, TContext = unknown>(
  options: UseMutationOptions<TData, TError, TVariables, TContext>,
): UseMutationResult<TData, TError, TVariables, TContext> {
  const mutation = useMutation(options);
  const running = useRef<Promise<TData> | null>(null);
  const send = mutation.mutateAsync;

  const mutateAsync = useCallback<UseMutateAsyncFunction<TData, TError, TVariables, TContext>>(
    (...args) => {
      if (running.current !== null) return running.current;
      const release = () => {
        running.current = null;
      };
      const answer = send(...args);
      running.current = answer;
      answer.then(release, release);
      return answer;
    },
    [send],
  );
  const mutate = useCallback<typeof mutation.mutate>((...args) => void mutateAsync(...args).catch(ignore), [mutateAsync]);
  return { ...mutation, mutate, mutateAsync };
}
