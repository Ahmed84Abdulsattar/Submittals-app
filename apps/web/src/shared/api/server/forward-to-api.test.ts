// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import { handleApiRequest } from './api-route';
import { API_UNREACHABLE_DETAIL, forwardToApi, upstreamUrl, type Fetcher } from './forward-to-api';

const target = new URL('http://innovo-api:4000');

function upstream(response: Response) {
  return vi.fn<Fetcher>(() => Promise.resolve(response));
}

describe('upstreamUrl', () => {
  it('keeps the /api path and the query, on the target origin (with its path prefix)', () => {
    expect(upstreamUrl('https://web.example.test/api/submittals?page=2', target)?.toString()).toBe(
      'http://innovo-api:4000/api/submittals?page=2',
    );
    expect(upstreamUrl('https://web.example.test/api/x', new URL('http://gw/prefix/'))?.toString()).toBe('http://gw/prefix/api/x');
  });

  it('never leaves the target origin and refuses paths outside /api/', () => {
    expect(upstreamUrl('https://web.example.test/api/%2F%2Fevil.test/x', target)?.origin).toBe('http://innovo-api:4000');
    expect(upstreamUrl('https://web.example.test/login', target)).toBeNull();
  });
});

describe('forwardToApi (D58)', () => {
  it('streams a write with its cookies and CSRF header, minus hop-by-hop headers', async () => {
    const fetcher = upstream(new Response('{"ok":true}', { status: 201, headers: { 'content-type': 'application/json' } }));
    const request = new Request('https://web.example.test/api/issues', {
      method: 'POST',
      headers: { cookie: 'innovo_session=s', 'x-csrf-token': 't', connection: 'keep-alive', 'x-middleware-subrequest': 'x' },
      body: '{"title":"Leak"}',
    });
    const response = await forwardToApi(request, target, fetcher);
    const [url, init] = fetcher.mock.calls[0] ?? [];
    const headers = new Headers(init?.headers);
    expect(url).toBe('http://innovo-api:4000/api/issues');
    expect(init?.method).toBe('POST');
    expect(init?.duplex).toBe('half');
    expect(init?.redirect).toBe('manual');
    expect(headers.get('cookie')).toBe('innovo_session=s');
    expect(headers.get('x-csrf-token')).toBe('t');
    expect(headers.get('connection')).toBeNull();
    expect(headers.get('x-middleware-subrequest')).toBeNull();
    expect(headers.get('x-forwarded-proto')).toBe('https');
    expect(headers.get('accept-encoding')).toBe('identity');
    expect(response.status).toBe(201);
    expect(await response.json()).toEqual({ ok: true });
  });

  it('sets X-Forwarded-Host and -Proto itself, never the values the client sent (security review F1)', async () => {
    const fetcher = upstream(new Response('{}'));
    const request = new Request('https://submittals.example.test/api/me', {
      headers: { host: 'submittals.example.test', 'x-forwarded-host': 'evil.test', 'x-forwarded-proto': 'gopher', 'x-forwarded-for': '203.0.113.7' },
    });
    await forwardToApi(request, target, fetcher);
    const headers = new Headers(fetcher.mock.calls[0]?.[1].headers);
    expect(headers.get('x-forwarded-host')).toBe('submittals.example.test');
    expect(headers.get('x-forwarded-proto')).toBe('https');
    // The client address chain is the ingress's; the API decides how many hops it trusts.
    expect(headers.get('x-forwarded-for')).toBe('203.0.113.7');
  });

  it('sends no body for GET and keeps every Set-Cookie separate', async () => {
    const answer = new Response(null, { status: 204 });
    answer.headers.append('set-cookie', 'innovo_session=a; HttpOnly');
    answer.headers.append('set-cookie', 'innovo_csrf=b');
    const fetcher = upstream(answer);
    const response = await forwardToApi(new Request('http://localhost/api/auth/login'), target, fetcher);
    expect(fetcher.mock.calls[0]?.[1].body).toBeUndefined();
    expect(response.status).toBe(204);
    expect(response.headers.getSetCookie()).toEqual(['innovo_session=a; HttpOnly', 'innovo_csrf=b']);
  });

  it('drops the encoding headers of a body the fetch already decoded', async () => {
    const fetcher = upstream(new Response('x', { headers: { 'content-encoding': 'gzip', 'content-length': '99', 'x-request-id': 'r1' } }));
    const response = await forwardToApi(new Request('http://localhost/api/export'), target, fetcher);
    expect(response.headers.get('content-encoding')).toBeNull();
    expect(response.headers.get('content-length')).toBeNull();
    expect(response.headers.get('x-request-id')).toBe('r1');
  });

  it('answers 502 problem+json, without internals, when the API cannot be reached', async () => {
    const fetcher = vi.fn<Fetcher>(() => Promise.reject(new TypeError('connect ECONNREFUSED 10.0.0.4:4000')));
    const response = await forwardToApi(new Request('http://localhost/api/me'), target, fetcher);
    expect(response.status).toBe(502);
    expect(response.headers.get('content-type')).toBe('application/problem+json');
    const body = await response.text();
    expect(JSON.parse(body)).toMatchObject({ status: 502, code: 'INTERNAL', detail: API_UNREACHABLE_DETAIL });
    expect(body).not.toContain('ECONNREFUSED');
  });
});

describe('the /api route', () => {
  it('is a 404 in a mock build (the service worker answers in the browser)', async () => {
    const fetcher = vi.fn<Fetcher>();
    const response = await handleApiRequest(new Request('http://localhost/api/me'), { NEXT_PUBLIC_API_MODE: 'mock' }, fetcher);
    expect(response.status).toBe(404);
    expect(fetcher).not.toHaveBeenCalled();
  });

  it('forwards to API_PROXY_TARGET in a live build, and is a 502 when production has none', async () => {
    const fetcher = upstream(new Response('{}'));
    await handleApiRequest(new Request('http://localhost/api/me'), { NEXT_PUBLIC_API_MODE: 'live', API_PROXY_TARGET: 'http://api:8080' }, fetcher);
    expect(fetcher.mock.calls[0]?.[0]).toBe('http://api:8080/api/me');
    const error = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const missing = await handleApiRequest(new Request('http://localhost/api/me'), { NODE_ENV: 'production', NEXT_PUBLIC_API_MODE: 'live' }, fetcher);
    expect(missing.status).toBe(502);
    error.mockRestore();
  });
});
