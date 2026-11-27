import { GraphRequestError } from '../../domain/errors';

export type FetchLike = typeof fetch;

export const GRAPH_ROOT = 'https://graph.microsoft.com/v1.0';
const GRAPH_HOST = 'https://graph.microsoft.com/';
const MAX_ATTEMPTS = 4;

export interface AccessTokenProvider {
  /** A valid Graph access token (refreshed when needed). Never logged. */
  accessToken(): Promise<string>;
}

const sleep = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

/** Seconds from a `Retry-After` header (delay form), else exponential backoff; capped at 30 s. */
function retryDelayMs(attempt: number, header: string | null): number {
  const seconds = header === null ? Number.NaN : Number(header);
  const ms = Number.isFinite(seconds) ? seconds * 1000 : 500 * 2 ** attempt;
  return Math.min(30_000, Math.max(0, ms));
}

/** A delta link comes from our own store but is replayed to Graph with a bearer token: only Graph URLs are followed. */
export function assertGraphUrl(url: string): string {
  if (!url.startsWith(GRAPH_HOST)) throw new GraphRequestError(0, 'a link outside graph.microsoft.com was refused');
  return url;
}

/**
 * Thin Graph client: bearer token, JSON, retry on 429 / 503 / 504 with Retry-After. The only code that talks to
 * graph.microsoft.com; every call goes through the injected fetch, so tests use a fake tenant.
 */
export class GraphHttp {
  constructor(
    private readonly fetcher: FetchLike,
    private readonly tokens: AccessTokenProvider,
    private readonly sleeper: (ms: number) => Promise<void> = sleep,
  ) {}

  async json<T>(url: string): Promise<T> {
    const response = await this.get(url, 'application/json');
    return (await response.json()) as T;
  }

  async bytes(url: string): Promise<Uint8Array> {
    const response = await this.get(url, '*/*');
    return new Uint8Array(await response.arrayBuffer());
  }

  private async get(url: string, accept: string): Promise<Response> {
    for (let attempt = 0; ; attempt += 1) {
      const token = await this.tokens.accessToken();
      const response = await this.fetcher(assertGraphUrl(url), {
        headers: { authorization: `Bearer ${token}`, accept },
      });
      if (response.ok) return response;
      const retryable = response.status === 429 || response.status === 503 || response.status === 504;
      if (!retryable || attempt + 1 >= MAX_ATTEMPTS) {
        throw new GraphRequestError(response.status, new URL(url).pathname.slice(0, 120));
      }
      await this.sleeper(retryDelayMs(attempt, response.headers.get('retry-after')));
    }
  }
}
