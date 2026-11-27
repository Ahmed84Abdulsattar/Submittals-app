import { checkRuntimeConfig } from './shared/security/runtime-check';

/**
 * Runs once when the web server starts (not during `next build`): a live production server without a valid
 * API_PROXY_TARGET stops here with a clear message instead of answering every API call with 502 (D58).
 */
export function register(): void {
  if (process.env.NEXT_RUNTIME !== 'nodejs' || process.env.NEXT_PHASE === 'phase-production-build') return;
  checkRuntimeConfig({
    NODE_ENV: process.env.NODE_ENV,
    NEXT_PUBLIC_API_MODE: process.env.NEXT_PUBLIC_API_MODE,
    API_PROXY_TARGET: process.env.API_PROXY_TARGET,
  });
}
