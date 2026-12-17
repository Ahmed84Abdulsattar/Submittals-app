/**
 * Same-origin `/api/*` -> NestJS API, on the web server (live mode, D58). The browser only ever talks to its own origin,
 * so the SameSite=Strict session cookie and the CSRF cookie belong to one site; the API's address (API_PROXY_TARGET, e.g.
 * the API container's internal URL on Azure) is read at run time, so one image serves every environment.
 *
 * Bodies are streamed both ways (uploads and exports are never buffered in the web server). Server-side only: this and
 * the browser transport (`http-transport.ts`) are the two places that call fetch (CONTRIBUTING.md 4.6b).
 */

/** Hop-by-hop headers (RFC 9110 7.6.1) and those the forwarding fetch sets itself. */
const DROPPED_REQUEST_HEADERS = new Set([
  'connection',
  'keep-alive',
  'proxy-authenticate',
  'proxy-authorization',
  'proxy-connection',
  'te',
  'trailer',
  'transfer-encoding',
  'upgrade',
  'host',
  'content-length',
  'accept-encoding',
  'expect',
]);

/** The fetch decodes compressed answers, so their encoding and length no longer describe the body it hands on. */
const DROPPED_RESPONSE_HEADERS = new Set([
  'connection',
  'keep-alive',
  'transfer-encoding',
  'trailer',
  'upgrade',
  'content-encoding',
  'content-length',
]);

const NO_BODY_METHODS = new Set(['GET', 'HEAD']);
/** A Response with one of these statuses must not carry a body (the constructor throws). */
const NULL_BODY_STATUSES = new Set([204, 205, 304]);

export type Fetcher = (input: string, init: RequestInit & { duplex?: 'half' }) => Promise<Response>;

/** `/api/x?y` on the web origin -> `<target>/api/x?y` (a path prefix on the target is kept). Null if not under /api/. */
export function upstreamUrl(requestUrl: string, target: URL): URL | null {
  const incoming = new URL(requestUrl);
  if (!incoming.pathname.startsWith('/api/')) return null;
  const prefix = target.pathname.replace(/\/+$/, '');
  const url = new URL(target.origin);
  url.pathname = `${prefix}${incoming.pathname}`;
  url.search = incoming.search;
  return url;
}

function forwardedRequestHeaders(request: Request): Headers {
  const headers = new Headers();
  request.headers.forEach((value, key) => {
    const name = key.toLowerCase();
    if (DROPPED_REQUEST_HEADERS.has(name) || name.startsWith('x-middleware-')) return;
    headers.set(name, value);
  });
  // The web server is authoritative for these two (security review F1): what the client sent is never passed on. X-Forwarded-For
  // is passed as received (the ingress in front sets it; Next fills it from the socket only when absent).
  const incoming = new URL(request.url);
  headers.set('x-forwarded-host', request.headers.get('host') ?? incoming.host);
  headers.set('x-forwarded-proto', incoming.protocol.replace(':', ''));
  // Plain bodies: the web server would only decode and re-encode them.
  headers.set('accept-encoding', 'identity');
  return headers;
}

function forwardedResponseHeaders(upstream: Response): Headers {
  const headers = new Headers();
  upstream.headers.forEach((value, key) => {
    if (DROPPED_RESPONSE_HEADERS.has(key.toLowerCase()) || key.toLowerCase() === 'set-cookie') return;
    headers.set(key, value);
  });
  // Several cookies (session + CSRF) must stay separate headers, never one joined line.
  for (const cookie of upstream.headers.getSetCookie()) headers.append('set-cookie', cookie);
  return headers;
}

/** RFC 7807 answer of the forwarder itself (the contracts' ProblemDetails shape). */
export function problemResponse(status: 404 | 502, title: string, detail: string): Response {
  const code = status === 404 ? 'NOT_FOUND' : 'INTERNAL';
  return new Response(JSON.stringify({ type: 'about:blank', title, status, code, detail }), {
    status,
    headers: { 'content-type': 'application/problem+json', 'cache-control': 'no-store' },
  });
}

export const API_UNREACHABLE_DETAIL = 'The Submittals server could not be reached. Try again in a minute.';

/** Forwards one browser request to the API and streams its answer back; 502 when the API cannot be reached. */
export async function forwardToApi(request: Request, target: URL, fetcher: Fetcher = fetch): Promise<Response> {
  const url = upstreamUrl(request.url, target);
  if (url === null) return problemResponse(404, 'Not found', 'There is no such API path.');
  const hasBody = !NO_BODY_METHODS.has(request.method.toUpperCase()) && request.body !== null;
  try {
    const upstream = await fetcher(url.toString(), {
      method: request.method,
      headers: forwardedRequestHeaders(request),
      body: hasBody ? request.body : undefined,
      ...(hasBody ? { duplex: 'half' as const } : {}),
      redirect: 'manual',
      cache: 'no-store',
      // Without this, fetch turns a 401 to a streamed body into a network error (it cannot send the body again), and a wrong
      // password read "server not answering". The cookie travels as a plain header, so nothing is left out.
      credentials: 'omit',
      signal: request.signal,
    });
    return new Response(NULL_BODY_STATUSES.has(upstream.status) ? null : upstream.body, {
      status: upstream.status,
      statusText: upstream.statusText,
      headers: forwardedResponseHeaders(upstream),
    });
  } catch {
    return problemResponse(502, 'Server unavailable', API_UNREACHABLE_DETAIL);
  }
}
