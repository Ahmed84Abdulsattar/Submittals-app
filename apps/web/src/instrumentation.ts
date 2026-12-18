import { apiProxyTarget } from './shared/security/web-env';

/**
 * Runs once when the web server starts (not during `next build`): a production server without a valid
 * API_PROXY_TARGET stops here with a clear message instead of answering every API call with 502 (D58).
 */
export function register(): void {
  if (process.env.NEXT_RUNTIME !== 'nodejs' || process.env.NEXT_PHASE === 'phase-production-build') return;
  apiProxyTarget({
    NODE_ENV: process.env.NODE_ENV,
    API_PROXY_TARGET: process.env.API_PROXY_TARGET,
  });
}
