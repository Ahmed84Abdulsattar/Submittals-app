import type { ReadableStream } from 'node:stream/web';
import { GraphRequestError, SourceFileTooLargeError } from '../../domain/errors';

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

/** The declared size may be missing or wrong, so the bytes are counted; leaving the loop cancels the download. */
async function readUpTo(body: ReadableStream<Uint8Array> | null, maxBytes: number): Promise<Uint8Array> {
  const chunks: Uint8Array[] = [];
  let size = 0;
  for await (const chunk of body ?? []) {
    size += chunk.byteLength;
    if (size > maxBytes) throw new SourceFileTooLargeError(maxBytes);
    chunks.push(chunk);
  }
  const all = new Uint8Array(size);
  let at = 0;
  for (const chunk of chunks) {
    all.set(chunk, at);
    at += chunk.byteLength;
  }
  return all;
}

/** The `error.code` of a failed answer; null when the body is no Graph error. */
async function graphCodeOf(response: Response): Promise<string | null> {
  const body = (await response.json().catch(() => null)) as { error?: { code?: unknown } | null } | null;
  const code = body?.error?.code;
  return typeof code === 'string' ? code.slice(0, 80) : null;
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

  /** The whole body, never more than `maxBytes` in memory: a huge file in a watched folder must not end the process. */
  async bytes(url: string, maxBytes: number): Promise<Uint8Array> {
    const response = await this.get(url, '*/*');
    if (Number(response.headers.get('content-length') ?? 0) > maxBytes) {
      await response.body?.cancel();
      throw new SourceFileTooLargeError(maxBytes);
    }
    return readUpTo(response.body as ReadableStream<Uint8Array> | null, maxBytes);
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
        throw new GraphRequestError(response.status, new URL(url).pathname.slice(0, 120), await graphCodeOf(response));
      }
      await this.sleeper(retryDelayMs(attempt, response.headers.get('retry-after')));
    }
  }
}
