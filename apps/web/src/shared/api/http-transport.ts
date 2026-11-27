import { ProblemDetailsSchema, type ProblemDetails } from '@innovo/contracts';
import { RequestCancelledError, currentSignal, wasCancelled } from './abort';
import { ApiError } from './errors';

/** Anything that validates an unknown JSON body into T (a Zod schema from @innovo/contracts). */
export interface ResponseSchema<T> {
  parse(data: unknown): T;
}

export interface RequestOptions {
  readonly params?: URLSearchParams;
  /** Serialised as JSON. */
  readonly json?: unknown;
  readonly formData?: FormData;
  /** Cancels the request; defaults to the signal of the query that started it (see abort.ts withSignal). */
  readonly signal?: AbortSignal;
}

/**
 * Name of the CSRF cookie the API sets at login (apps/api common/auth/session-cookie.ts): `__Host-innovo_csrf` in
 * production (Secure cookies; the prefix stops a sub-domain from planting one, security review W3), `innovo_csrf` over plain http
 * in development and e2e. The secure name wins when both exist.
 */
export const CSRF_COOKIE_SECURE = '__Host-innovo_csrf';
export const CSRF_COOKIE = 'innovo_csrf';
export const CSRF_COOKIES = [CSRF_COOKIE_SECURE, CSRF_COOKIE] as const;
export const CSRF_HEADER = 'x-csrf-token';

const SAFE_METHODS = ['GET', 'HEAD', 'OPTIONS'];

/** The CSRF token in a `name=value; name=value` cookie string: the secure name first, then the plain one. */
export function csrfTokenOf(cookieHeader: string): string | undefined {
  const cookies = new Map<string, string>();
  for (const part of cookieHeader.split(';')) {
    const [name, ...value] = part.trim().split('=');
    if (name) cookies.set(name, value.join('='));
  }
  const found = CSRF_COOKIES.map((name) => cookies.get(name)).find((value) => value !== undefined);
  return found === undefined ? undefined : decodeURIComponent(found);
}

/** The CSRF token the browser holds (live mode); undefined outside a browser or before login. */
function csrfFromCookie(): string | undefined {
  if (typeof document === 'undefined') return undefined;
  return csrfTokenOf(document.cookie);
}

/** Reads the RFC 7807 body of an error answer; null when the server sent something else. */
async function readProblem(response: Response): Promise<ProblemDetails | null> {
  try {
    const parsed = ProblemDetailsSchema.safeParse(await response.json());
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

/**
 * The only code in the web app that calls fetch (CONTRIBUTING.md 4.6b): URL building, JSON bodies,
 * error mapping to ApiError. Response validation is the caller's schema.
 */
export class HttpTransport {
  constructor(
    private readonly baseUrl: string,
    /** Awaited before every request; mock mode uses it to wait until the mock worker is running. */
    private readonly beforeRequest: () => Promise<void>,
    /** Added to every request (the contract tests use it to act as a given demo user). */
    private readonly extraHeaders: Readonly<Record<string, string>> = {},
    /** The fetch to use; tests pass one with a cookie jar to act as a signed-in browser. */
    private readonly fetcher: typeof fetch = (input, init) => fetch(input, init),
  ) {}

  json<T>(method: string, path: string, schema: ResponseSchema<T>, options: RequestOptions = {}): Promise<T> {
    return this.guarded(path, options, async (signal) => {
      const response = await this.send(method, path, 'application/json', options, signal);
      return schema.parse(await response.json());
    });
  }

  blob(method: string, path: string, options: RequestOptions = {}): Promise<Blob> {
    return this.guarded(path, options, async (signal) => {
      const response = await this.send(method, path, '*/*', options, signal);
      return response.blob();
    });
  }

  /** For answers with no body (204). */
  empty(method: string, path: string, options: RequestOptions = {}): Promise<void> {
    return this.guarded(path, options, async (signal) => {
      await this.send(method, path, '*/*', options, signal);
    });
  }

  /**
   * Takes the request's signal synchronously (the caller's, or the running query's), and turns a cancellation (abort,
   * or WebKit's TypeError for a fetch cancelled with the page) into RequestCancelledError (COMPAT-F2).
   */
  private async guarded<T>(path: string, options: RequestOptions, run: (signal?: AbortSignal) => Promise<T>): Promise<T> {
    const signal = options.signal ?? currentSignal();
    try {
      return await run(signal);
    } catch (error) {
      if (!(error instanceof ApiError) && wasCancelled(error, signal)) throw new RequestCancelledError(path);
      throw error;
    }
  }

  private async send(
    method: string,
    path: string,
    accept: string,
    options: RequestOptions,
    signal: AbortSignal | undefined,
  ): Promise<Response> {
    await this.beforeRequest();
    if (signal?.aborted) throw new RequestCancelledError(path);
    const query = options.params?.toString();
    const headers: Record<string, string> = { accept, ...this.extraHeaders };
    // Live API: writes carry the CSRF token echoed from its cookie (an explicit header, e.g. in tests, wins).
    const csrf = SAFE_METHODS.includes(method) ? undefined : csrfFromCookie();
    if (csrf !== undefined && headers[CSRF_HEADER] === undefined) headers[CSRF_HEADER] = csrf;
    if (options.json !== undefined) headers['content-type'] = 'application/json';
    const response = await this.fetcher(`${this.baseUrl}${path}${query ? `?${query}` : ''}`, {
      method,
      headers,
      // The session lives in an httpOnly cookie (live API); the mock ignores it.
      credentials: 'include',
      signal,
      body:
        options.formData ?? (options.json === undefined ? undefined : JSON.stringify(options.json)),
    });
    if (!response.ok) {
      throw new ApiError(response.status, path, await readProblem(response), response.headers.get('x-request-id'));
    }
    return response;
  }
}
