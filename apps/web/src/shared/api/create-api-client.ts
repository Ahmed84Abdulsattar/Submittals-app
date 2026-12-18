import type { ApiClient } from './api-client';
import { HttpApiClient } from './http-api-client';

/**
 * Where the browser reaches the API. Default: the same origin `/api`, which the route `src/app/api/[...path]` forwards to
 * the NestJS API (API_PROXY_TARGET), so the SameSite=Strict session cookie works.
 * Next inlines NEXT_PUBLIC_* only when it is referenced literally like this.
 */
const API_BASE_URL = process.env.NEXT_PUBLIC_API_BASE_URL || '/api';

export const createApiClient = (): ApiClient => new HttpApiClient(API_BASE_URL);
