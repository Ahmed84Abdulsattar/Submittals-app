import { NotInBrowserError } from './errors';

/**
 * Stand-in for `msw/browser` in the server bundles (next.config.ts, turbopack.resolveAlias).
 * msw/browser has no Node build, but the mock API is only ever started in the browser,
 * so this is never called; it exists so server rendering can bundle the same import graph.
 */
export function setupWorker(): never {
  throw new NotInBrowserError();
}
