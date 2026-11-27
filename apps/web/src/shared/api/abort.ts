/**
 * Cancelled requests are not failures (COMPAT-F2). TanStack Query aborts a query's fetch when nobody needs it any more,
 * and the browser cancels every fetch of a page that is being left. WebKit rejects those with a TypeError ("Load
 * failed", "Fetch API cannot load … due to access control checks"), which looked like an error and, unhandled, reached
 * the window. The transport turns them into one typed RequestCancelledError, and nothing reports that one.
 */

/** A request that was cancelled (its signal aborted, or the page is being left): never shown, never reported. */
export class RequestCancelledError extends Error {
  constructor(readonly path: string) {
    super(`Request to ${path} was cancelled.`);
    this.name = 'AbortError';
  }
}

export function isRequestCancelled(error: unknown): error is RequestCancelledError {
  return error instanceof RequestCancelledError;
}

/** The signal of the query whose queryFn is running right now (set for its synchronous start, see withSignal). */
let ambient: AbortSignal | undefined;

/**
 * Runs `start` with `signal` as the signal of every API request it begins synchronously. The client methods call the
 * transport synchronously, so a queryFn `() => client.listProjects()` passes TanStack Query's signal without every
 * ApiClient method taking a signal parameter.
 */
export function withSignal<T>(signal: AbortSignal | undefined, start: () => T): T {
  const previous = ambient;
  ambient = signal;
  try {
    return start();
  } finally {
    ambient = previous;
  }
}

/** The signal for a request that starts now (read synchronously when the request begins). */
export function currentSignal(): AbortSignal | undefined {
  return ambient;
}

let leaving = false;
let watching = false;

/** From `pagehide` until the page shows again (back / forward cache), fetches the browser cancels are not errors. */
function watchPageLifecycle(): void {
  if (watching || typeof window === 'undefined') return;
  watching = true;
  window.addEventListener('pagehide', () => {
    leaving = true;
  });
  window.addEventListener('pageshow', () => {
    leaving = false;
  });
}

watchPageLifecycle();

/** An AbortError, as an Error or a DOMException (which is not an Error in every runtime). */
function isAbortError(error: unknown): boolean {
  return typeof error === 'object' && error !== null && (error as { name?: unknown }).name === 'AbortError';
}

/**
 * True when a failed fetch was a cancellation: an AbortError, or any failure once the request's signal has aborted or
 * the page is being left (WebKit reports those as a TypeError with a CORS-like message).
 */
export function wasCancelled(error: unknown, signal: AbortSignal | undefined): boolean {
  return isAbortError(error) || signal?.aborted === true || (error instanceof TypeError && leaving);
}

/**
 * Last line of defence: a cancelled request whose promise nobody awaited is not an uncaught error. Only
 * RequestCancelledError is swallowed; every other unhandled rejection still reaches the console.
 */
export function ignoreCancelledRejections(target: Window): () => void {
  const onRejection = (event: PromiseRejectionEvent) => {
    if (isRequestCancelled(event.reason)) event.preventDefault();
  };
  target.addEventListener('unhandledrejection', onRejection);
  return () => target.removeEventListener('unhandledrejection', onRejection);
}
