import type { ApiClient } from './api-client';
import { apiMode as configuredMode, type ApiMode } from './config';
import { MockApiUnavailableError } from './errors';
import { HttpApiClient } from './http-api-client';

/** Same-origin path the mock service worker answers on. */
export const MOCK_API_BASE_URL = '/api';

/**
 * Where the live API is reached from the browser. Default: the same origin `/api`, which the route
 * `src/app/api/[...path]` forwards to the NestJS API (API_PROXY_TARGET), so the SameSite=Strict session cookie works.
 * Next inlines NEXT_PUBLIC_* only when it is referenced literally like this.
 */
export const LIVE_API_BASE_URL = process.env.NEXT_PUBLIC_API_BASE_URL || '/api';

/**
 * Loads the mock API only in mock mode, so it is never part of the live code path. In a live build the condition is the
 * constant `false` (NEXT_PUBLIC_API_MODE is inlined), so the bundler drops the import and the mock chunk (MSW, seed data,
 * demo accounts) is not in the build at all (D58).
 */
function startMockApi(): Promise<void> {
  // Keep the literal comparison: a helper call would hide the constant from the bundler.
  if (process.env.NEXT_PUBLIC_API_MODE !== 'live') return import('@/mocks').then((mocks) => mocks.startMockApi());
  return Promise.reject(new MockApiUnavailableError('START_FAILED'));
}

/** Picks the ApiClient for NEXT_PUBLIC_API_MODE. Switching mock to live changes no screen code. */
export function createApiClient(mode: ApiMode = configuredMode): ApiClient {
  if (mode === 'live') return new HttpApiClient(LIVE_API_BASE_URL);
  return new HttpApiClient(MOCK_API_BASE_URL, startMockApi);
}
