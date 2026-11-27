import { afterEach, describe, expect, it, vi } from 'vitest';
import { RequestCancelledError, ignoreCancelledRejections, withSignal } from './abort';
import { createQueryClient } from './api-provider';
import { isApiUnreachable } from './errors';
import { HttpApiClient } from './http-api-client';

const BASE_URL = 'http://api.test/api';
const ok = () => new Response(JSON.stringify({ status: 'ok' }), { status: 200, headers: { 'content-type': 'application/json' } });

/** A fetch that answers only when told to, and fails the way WebKit does when its signal aborts. */
function pendingFetch() {
  const seen: (AbortSignal | undefined)[] = [];
  const fetcher = vi.fn((_input: RequestInfo | URL, init?: RequestInit) => {
    const signal = init?.signal ?? undefined;
    seen.push(signal);
    return new Promise<Response>((_resolve, reject) => {
      signal?.addEventListener('abort', () => reject(new TypeError('Fetch API cannot load x due to access control checks.')));
    });
  });
  return { fetcher, seen };
}

const clientWith = (fetcher: typeof fetch) => new HttpApiClient(BASE_URL, () => Promise.resolve(), {}, fetcher);

afterEach(() => {
  window.dispatchEvent(new Event('pageshow'));
});

describe('cancelled requests are not errors (COMPAT-F2)', () => {
  it('passes the running query signal to fetch and turns WebKit abort TypeError into RequestCancelledError', async () => {
    const { fetcher, seen } = pendingFetch();
    const controller = new AbortController();
    const request = withSignal(controller.signal, () => clientWith(fetcher).health());
    await vi.waitFor(() => expect(fetcher).toHaveBeenCalled());
    expect(seen[0]).toBe(controller.signal);
    controller.abort();
    const error: unknown = await request.catch((e: unknown) => e);
    expect(error).toBeInstanceOf(RequestCancelledError);
    expect(isApiUnreachable(error)).toBe(false);
  });

  it('does not call fetch at all when the signal is already aborted', async () => {
    const fetcher = vi.fn(() => Promise.resolve(ok()));
    const controller = new AbortController();
    controller.abort();
    await expect(withSignal(controller.signal, () => clientWith(fetcher).health())).rejects.toBeInstanceOf(RequestCancelledError);
    expect(fetcher).not.toHaveBeenCalled();
  });

  it('treats a fetch the browser cancels while the page is left as cancelled, and a later network failure as a failure', async () => {
    const failing = vi.fn(() => Promise.reject(new TypeError('Load failed')));
    window.dispatchEvent(new Event('pagehide'));
    await expect(clientWith(failing).health()).rejects.toBeInstanceOf(RequestCancelledError);
    window.dispatchEvent(new Event('pageshow'));
    const error: unknown = await clientWith(failing).health().catch((e: unknown) => e);
    expect(error).toBeInstanceOf(TypeError);
    expect(isApiUnreachable(error)).toBe(true);
  });

  it('gives every queryFn the query signal: a cancelled query ends quietly, with no error state', async () => {
    const { fetcher, seen } = pendingFetch();
    const api = clientWith(fetcher);
    const queryClient = createQueryClient();
    const onError = vi.fn();
    queryClient.getQueryCache().subscribe((event) => {
      if (event.type === 'updated' && event.action.type === 'error') onError(event.action.error);
    });
    const run = queryClient.fetchQuery({ queryKey: ['health'], queryFn: () => api.health() }).catch((e: unknown) => e);
    await vi.waitFor(() => expect(fetcher).toHaveBeenCalled());
    expect(seen[0]).toBeInstanceOf(AbortSignal);
    await queryClient.cancelQueries({ queryKey: ['health'] });
    await run;
    expect(seen[0]?.aborted).toBe(true);
    expect(onError).not.toHaveBeenCalled();
    expect(queryClient.getQueryState(['health'])?.status).toBe('pending');
  });

  it('keeps an unawaited cancelled request from reaching the window as an uncaught error, and only that', () => {
    const stop = ignoreCancelledRejections(window);
    const rejection = (reason: unknown) => Object.assign(new Event('unhandledrejection', { cancelable: true }), { reason });
    const cancelled = rejection(new RequestCancelledError('/projects'));
    window.dispatchEvent(cancelled);
    expect(cancelled.defaultPrevented).toBe(true);
    const real = rejection(new Error('boom'));
    window.dispatchEvent(real);
    expect(real.defaultPrevented).toBe(false);
    stop();
  });
});
