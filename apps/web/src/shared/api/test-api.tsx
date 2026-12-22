import { useQuery } from '@tanstack/react-query';
import { act, render, screen } from '@testing-library/react';
import { useRef, type ReactNode } from 'react';
import { ToastProvider } from '@innovo/ui';
import type { ApiClient } from './api-client';
import { ApiProvider } from './api-provider';

/** Tests only: an ApiClient with the given methods; any other call fails the test with its name. */
export function apiOf(methods: Partial<ApiClient>): ApiClient {
  return new Proxy(methods, {
    get(target, name: string) {
      const method = target[name as keyof ApiClient];
      if (method === undefined) throw new Error(`Unexpected ApiClient call: ${name}`);
      return method;
    },
  }) as ApiClient;
}

/** Tests only: the providers a data hook needs, with only the given ApiClient methods. */
export function apiWrapper(methods: Partial<ApiClient>) {
  const client = apiOf(methods);
  return function Wrapper({ children }: { children: ReactNode }) {
    return (
      <ApiProvider client={client}>
        <ToastProvider>{children}</ToastProvider>
      </ApiProvider>
    );
  };
}

/** Tests only: renders one "Run" button that calls what the hook returns, and gives the button back. */
export function renderAction(useRun: () => () => void, methods: Partial<ApiClient>): HTMLElement {
  function Action() {
    const run = useRun();
    return (
      <button type="button" onClick={run}>
        Run
      </button>
    );
  }
  render(<Action />, { wrapper: apiWrapper(methods) });
  return screen.getByRole('button', { name: 'Run' });
}

/** Tests only: every request already started has answered and every callback has run. */
export const settle = (): Promise<void> => act(() => new Promise<void>((resolve) => setTimeout(resolve, 0)));

/**
 * Tests only: a query on screen under `key` that answers once and then never again, so a write that waits for the
 * screens to be read again never finishes.
 */
export function useScreenQuery(key: readonly unknown[]): void {
  const calls = useRef(0);
  useQuery({
    queryKey: key,
    queryFn: () => (calls.current++ === 0 ? Promise.resolve('first') : new Promise<string>(() => undefined)),
  });
}

/** Tests only: an answer that never comes (the request stays on its way for the whole test). */
export const hang = (): Promise<never> => new Promise<never>(() => undefined);

/** Tests only: an empty answer, for a request whose answer the test does not read. */
export const ok = (): Promise<never> => Promise.resolve(undefined as never);
