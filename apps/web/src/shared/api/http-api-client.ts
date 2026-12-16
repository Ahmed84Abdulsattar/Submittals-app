import type { ApiClient } from './api-client';
import { IdeasHttp } from './http/ideas-http';

/**
 * ApiClient over HTTP + JSON. Every response is validated against its contract, so a drifting
 * mock or backend fails loudly instead of rendering wrong data. The methods live in the area classes
 * under `./http` (session, projects, sync, register, reporting, files, ideas); this class is the finished chain.
 * `baseUrl` is a parameter on purpose: the same client (and the contract tests) run against the mock or the real API.
 */
export class HttpApiClient extends IdeasHttp implements ApiClient {
  constructor(
    baseUrl: string,
    /** Awaited before every request; mock mode uses it to wait until the mock worker is running. */
    beforeRequest: () => Promise<void> = () => Promise.resolve(),
    /** Sent with every request; the contract tests pass `x-mock-user` to act as a demo user (mock only). */
    headers: Readonly<Record<string, string>> = {},
    /** Replaces `fetch` (tests: a browser-like cookie jar for the live API). */
    fetcher?: typeof fetch,
  ) {
    super(baseUrl, beforeRequest, headers, fetcher);
  }
}
