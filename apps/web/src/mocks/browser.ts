import { MockApiUnavailableError } from '@/shared/api/errors';
import { setupWorker } from 'msw/browser';
import { createHandlers } from './handlers';
import { createIndexedDbStore } from './store';

let started: Promise<void> | null = null;

/** Service workers only run in a secure context and in browsers that implement them. */
function assertServiceWorkerSupport(): void {
  if (typeof window !== 'undefined' && !window.isSecureContext) {
    throw new MockApiUnavailableError('INSECURE_CONTEXT');
  }
  if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) {
    throw new MockApiUnavailableError('NO_SERVICE_WORKER');
  }
}

async function start(): Promise<void> {
  assertServiceWorkerSupport();
  const worker = setupWorker(...createHandlers({ store: createIndexedDbStore() }));
  try {
    await worker.start({
      // Next.js assets, HMR and RSC requests are not ours: let them through untouched.
      onUnhandledFrame: 'bypass',
      quiet: process.env.NODE_ENV === 'production',
    });
  } catch {
    throw new MockApiUnavailableError('START_FAILED');
  }
}

/**
 * Registers the mock service worker once; later calls reuse the same promise.
 * A failed start is forgotten, so the next request retries instead of failing forever. Browser only.
 */
export function startMockApi(): Promise<void> {
  started ??= start().catch((error: unknown) => {
    started = null;
    throw error;
  });
  return started;
}
