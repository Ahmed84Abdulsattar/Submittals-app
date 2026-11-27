import { buildCsp } from './csp';
import { HSTS_VALUE } from './headers';
import { apiConnectOrigins, isHttpsEnforced, isLiveMode, type WebEnv } from './web-env';

/** The mock API's service worker script (public/). Nothing registers it in live mode, and it is not served there. */
export const MOCK_WORKER_PATH = '/mockServiceWorker.js';

/** What `src/proxy.ts` does with a request it sees. */
export type ProxyDecision = 'not-found' | 'page';

/**
 * Files a production server never hands out: source maps (no public source, D58) and, in a live build, the mock
 * service worker (the demo data service is not part of a live deployment).
 */
export function decideRequest(pathname: string, env: WebEnv): ProxyDecision {
  if (env.NODE_ENV === 'production' && pathname.endsWith('.map')) return 'not-found';
  if (isLiveMode(env) && pathname === MOCK_WORKER_PATH) return 'not-found';
  return 'page';
}

/** The per-request security headers of a page: the CSP with this response's nonce, and HSTS when served over HTTPS. */
export function pageSecurityHeaders(nonce: string, env: WebEnv): Record<string, string> {
  const https = isHttpsEnforced(env);
  const csp = buildCsp({
    nonce,
    development: env.NODE_ENV === 'development',
    upgradeInsecureRequests: https,
    connectOrigins: apiConnectOrigins(env),
  });
  return https ? { 'Content-Security-Policy': csp, 'Strict-Transport-Security': HSTS_VALUE } : { 'Content-Security-Policy': csp };
}
