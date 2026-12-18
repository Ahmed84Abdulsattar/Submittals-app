import type { ApiClient } from './api-client';
import { FilesHttp } from './http/files-http';

/**
 * ApiClient over HTTP + JSON. Every response is validated against its contract, so a drifting backend fails loudly
 * instead of rendering wrong data. The methods live in the area classes under `./http` (session, projects, sync,
 * register, reporting, files); this class is the finished chain.
 */
export class HttpApiClient extends FilesHttp implements ApiClient {
  constructor(
    baseUrl: string,
    /** Sent with every request; the contract tests pass the session of the user they act as. */
    headers: Readonly<Record<string, string>> = {},
    /** Replaces `fetch` (tests: a browser-like cookie jar). */
    fetcher?: typeof fetch,
  ) {
    super(baseUrl, headers, fetcher);
  }
}
