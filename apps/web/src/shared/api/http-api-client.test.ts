// @vitest-environment node
import { http, HttpResponse } from 'msw/http';
import { setupServer } from 'msw/node';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { ApiError } from './errors';
import { HttpApiClient } from './http-api-client';

const BASE_URL = 'http://api.test/api';
const server = setupServer();

beforeAll(() => server.listen({ onUnhandledFrame: 'error' }));
afterEach(() => server.resetHandlers());
afterAll(() => server.close());

describe('HttpApiClient', () => {
  it('returns the health response validated against the contract', async () => {
    server.use(http.get(`${BASE_URL}/health`, () => HttpResponse.json({ status: 'ok' })));
    await expect(new HttpApiClient(BASE_URL).health()).resolves.toEqual({ status: 'ok' });
  });

  it('waits for beforeRequest before calling the API', async () => {
    server.use(http.get(`${BASE_URL}/health`, () => HttpResponse.json({ status: 'ok' })));
    const beforeRequest = vi.fn(() => Promise.resolve());
    await new HttpApiClient(BASE_URL, beforeRequest).health();
    expect(beforeRequest).toHaveBeenCalledOnce();
  });

  it('throws a typed ApiError on a non-2xx status', async () => {
    server.use(http.get(`${BASE_URL}/health`, () => new HttpResponse(null, { status: 503 })));
    await expect(new HttpApiClient(BASE_URL).health()).rejects.toMatchObject({
      constructor: ApiError,
      status: 503,
    });
  });

  it('exposes the RFC 7807 code of an error answer', async () => {
    const problem = { type: 'about:blank', title: 'Not found', status: 404, code: 'NOT_FOUND' };
    server.use(
      http.get(`${BASE_URL}/projects/p1`, () => HttpResponse.json(problem, { status: 404 })),
    );
    const error = await new HttpApiClient(BASE_URL).getProject('p1').catch((e: unknown) => e);
    expect(error).toMatchObject({ status: 404, code: 'NOT_FOUND' });
  });

  it('gives the reason of a failure: the rule id and the server sentence, or the status', async () => {
    const detail = 'Project i128 is archived; activate it before importing.';
    const problem = {
      type: 'about:blank',
      title: 'Conflict',
      status: 409,
      code: 'CONFLICT',
      detail,
      errors: [{ path: '', message: detail, code: 'PROJECT_ARCHIVED' }],
    };
    server.use(
      http.get(`${BASE_URL}/projects/p1`, () => HttpResponse.json(problem, { status: 409 })),
      http.get(`${BASE_URL}/projects/p2`, () => new HttpResponse(null, { status: 409 })),
    );
    const client = new HttpApiClient(BASE_URL);
    const coded = (await client.getProject('p1').catch((e: unknown) => e)) as ApiError;
    expect(coded.reason).toEqual({ code: 'PROJECT_ARCHIVED', message: detail });
    const bare = (await client.getProject('p2').catch((e: unknown) => e)) as ApiError;
    expect(bare.reason.code).toBe('HTTP_409');
    expect(bare.reason.message).toContain('409');
  });

  it('deletes a project (204) and reads its delete preview', async () => {
    const counts = { files: 2, submittals: 40, comments: 1, corrections: 0, attachments: 0 };
    const preview = {
      ...counts,
      reviewRows: 3,
      members: 4,
      monthSnapshots: 2,
    };
    let deleted = false;
    server.use(
      http.get(`${BASE_URL}/projects/p1/delete/preview`, () => HttpResponse.json(preview)),
      http.delete(`${BASE_URL}/projects/p1`, () => {
        deleted = true;
        return new HttpResponse(null, { status: 204 });
      }),
    );
    const client = new HttpApiClient(BASE_URL);
    await expect(client.getProjectDeletePreview('p1')).resolves.toEqual(preview);
    await client.deleteProject('p1');
    expect(deleted).toBe(true);
  });

  it('sends list filters, sort and paging as query params', async () => {
    let seen = '';
    server.use(
      http.get(`${BASE_URL}/projects/p1/submittals`, ({ request }) => {
        seen = new URL(request.url).search;
        return HttpResponse.json({ items: [], page: 2, pageSize: 25, total: 0, totalPages: 0 });
      }),
    );
    await new HttpApiClient(BASE_URL).listSubmittals('p1', {
      logType: 'AB',
      status: ['B', 'UR'],
      sort: { field: 'dateSubmitted', direction: 'desc' },
      page: 2,
      pageSize: 25,
    });
    const params = new URLSearchParams(seen);
    expect(params.get('logType')).toBe('AB');
    expect(params.get('status')).toBe('B,UR');
    expect(params.get('sort')).toBe('-dateSubmitted');
    expect(params.get('page')).toBe('2');
  });

  it('rejects a body that does not match the contract', async () => {
    server.use(http.get(`${BASE_URL}/health`, () => HttpResponse.json({ status: 'down' })));
    await expect(new HttpApiClient(BASE_URL).health()).rejects.toThrow();
  });

  describe('demoAccounts', () => {
    const account = { name: 'A', email: 'a@innovogroup.com', role: 'ADMIN', password: 'x' };

    it('asks the mock for the demo logins outside production', async () => {
      server.use(http.get(`${BASE_URL}/dev/demo-accounts`, () => HttpResponse.json([account])));
      await expect(new HttpApiClient(BASE_URL).demoAccounts()).resolves.toEqual([account]);
    });

    it('answers an empty list without any request in a production build', async () => {
      vi.stubEnv('NODE_ENV', 'production');
      // An unhandled request would fail the test (onUnhandledFrame: 'error').
      await expect(new HttpApiClient(BASE_URL).demoAccounts()).resolves.toEqual([]);
      vi.unstubAllEnvs();
    });
  });

  describe('live API session', () => {
    it('sends credentials and echoes the CSRF cookie on writes only', async () => {
      const cookies = new Map<string, string>([['innovo_csrf', 'tok%2B1']]);
      vi.stubGlobal('document', {
        get cookie() {
          return [...cookies].map(([k, v]) => `${k}=${v}`).join('; ');
        },
      });
      const seen: Record<string, string | null> = {};
      server.use(
        http.get(`${BASE_URL}/me`, ({ request }) => {
          seen.get = request.headers.get('x-csrf-token');
          return HttpResponse.json({}, { status: 401 });
        }),
        http.post(`${BASE_URL}/auth/logout`, ({ request }) => {
          seen.post = request.headers.get('x-csrf-token');
          return new HttpResponse(null, { status: 204 });
        }),
      );
      const client = new HttpApiClient(BASE_URL);
      await client.getMe().catch(() => undefined);
      await client.logout();
      vi.unstubAllGlobals();
      expect(seen).toEqual({ get: null, post: 'tok+1' });
    });

    it("keeps the API's x-request-id on a failed answer (the error page's reference)", async () => {
      server.use(
        http.get(`${BASE_URL}/me`, () =>
          HttpResponse.json({}, { status: 500, headers: { 'x-request-id': '5b0f8e2a-1c3d' } }),
        ),
      );
      const error = await new HttpApiClient(BASE_URL).getMe().catch((e: unknown) => e);
      expect(error).toBeInstanceOf(ApiError);
      expect((error as ApiError).requestId).toBe('5b0f8e2a-1c3d');
    });

    it('lets an explicit x-csrf-token header win over the cookie', async () => {
      vi.stubGlobal('document', { cookie: 'innovo_csrf=cookie' });
      let sent: string | null = null;
      server.use(
        http.post(`${BASE_URL}/auth/logout`, ({ request }) => {
          sent = request.headers.get('x-csrf-token');
          return new HttpResponse(null, { status: 204 });
        }),
      );
      await new HttpApiClient(BASE_URL, undefined, { 'x-csrf-token': 'explicit' }).logout();
      vi.unstubAllGlobals();
      expect(sent).toBe('explicit');
    });
  });
});
