// @vitest-environment node
import 'fake-indexeddb/auto';
import { MAX_FILTER_VALUES, MAX_SHORT_TEXT, IssueCreateSchema } from '@innovo/contracts';
import { setupServer } from 'msw/node';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { logFile } from '@/shared/api/contract/helpers';
import { MockDb } from './db';
import { contentDisposition, contentTypeOf, safeFileName } from './download';
import { createHandlers } from './handlers';
import { createIndexedDbStore } from './store';

/** Security review rules of the mock (H1, H3, M3, M5, L3); the backend keeps the same rules. */

const BASE = 'http://localhost:3000/api';
const store = createIndexedDbStore('test-security');
const server = setupServer(
  ...createHandlers({ store, now: () => new Date('2026-10-19T09:00:00Z') }),
);

beforeAll(() => server.listen({ onUnhandledFrame: 'error' }));
afterAll(() => server.close());
afterEach(() => vi.unstubAllEnvs());

const as = (id: string) => ({ 'x-mock-user': id });
const json = (headers: Record<string, string>) => ({
  'content-type': 'application/json',
  ...headers,
});
const post = (path: string, body: unknown, headers: Record<string, string> = {}) =>
  fetch(`${BASE}${path}`, { method: 'POST', headers: json(headers), body: JSON.stringify(body) });

function upload(code: string, user: string, query = ''): Promise<Response> {
  const form = new FormData();
  form.append('file', logFile({ code }));
  return fetch(`${BASE}/source-files/upload${query}`, {
    method: 'POST',
    body: form,
    headers: as(user),
  });
}

describe('H1: upload by Project Code respects visibility', () => {
  it('only an admin can add a project by uploading; a PENDING project stays hidden from others', async () => {
    expect((await upload('sec1', 'u-admin')).status).toBe(202);
    expect((await upload('sec1', 'u-eng')).status).toBe(404);
    expect((await upload('sec1', 'u-eng', '?dryRun=true')).status).toBe(404);
    expect((await upload('sec-new', 'u-eng')).status).toBe(403);
    expect((await upload('sec-new', 'u-eng', '?dryRun=true')).status).toBe(403);
    expect((await upload('sec1', 'u-admin', '?dryRun=true')).status).toBe(202);
  });
});

describe('H3: demo helpers only outside production', () => {
  it('serves /dev/* and the impersonation header in tests', async () => {
    expect((await fetch(`${BASE}/dev/demo-accounts`)).status).toBe(200);
    expect((await fetch(`${BASE}/me`, { headers: as('u-admin') })).status).toBe(200);
  });

  it('has neither in a production build', async () => {
    vi.stubEnv('NODE_ENV', 'production');
    const impersonated = await fetch(`${BASE}/me`, { headers: as('u-admin') });
    expect(impersonated.status).toBe(401);
    const handlers = createHandlers({ store: createIndexedDbStore('test-security-prod') });
    const dev = handlers.filter((h) => h.info.path.toString().includes('/dev/'));
    expect(dev).toHaveLength(0);
  });
});

describe('M3: safe downloads', () => {
  it('cuts file names down to [A-Za-z0-9._-] and fixes the content type by extension', () => {
    expect(safeFileName('../../etc/pass wd<script>.pdf')).toBe('pass_wd_script_.pdf');
    expect(safeFileName('.hidden')).toBe('hidden');
    expect(safeFileName('???')).toBe('_');
    expect(safeFileName('')).toBe('file');
    expect(contentTypeOf('Drawing.PDF')).toBe('application/pdf');
    expect(contentTypeOf('run.exe')).toBeUndefined();
    expect(contentTypeOf('noextension')).toBeUndefined();
    expect(contentDisposition('a b.pdf')).toBe(
      'attachment; filename="a_b.pdf"; filename*=UTF-8\'\'a_b.pdf',
    );
  });
});

describe('M5: one failed-attempt counter for every e-mail', () => {
  it('locks an unknown e-mail like a real one, so the answers look the same', async () => {
    const statuses: number[] = [];
    for (let i = 0; i < 6; i += 1) {
      statuses.push(
        (await post('/auth/login', { email: 'ghost@innovogroup.com', password: 'x' })).status,
      );
    }
    expect(statuses).toEqual([401, 401, 401, 401, 401, 423]);
  });

  it('counts wrong current passwords of change-password and then locks', async () => {
    const login = await post('/auth/login', {
      email: 'engineer@innovogroup.com',
      password: 'Demo-Elena-2026!',
    });
    expect(login.status).toBe(200);
    const change = (current: string) =>
      post('/auth/change-password', {
        currentPassword: current,
        newPassword: 'A-brand-new-pass-1',
      });
    for (let i = 0; i < 5; i += 1) expect((await change(`wrong-${i}`)).status).toBe(401);
    expect((await change('Demo-Elena-2026!')).status).toBe(423);
    expect(
      (
        await post('/auth/login', {
          email: 'engineer@innovogroup.com',
          password: 'Demo-Elena-2026!',
        })
      ).status,
    ).toBe(423);
  });
});

describe('L3 and M3: attachments', () => {
  it('stores a safe name and type, serves nosniff, and only the uploader, a TM or an admin may delete', async () => {
    const db = new MockDb(store);
    const [project] = (await db.projects()).filter((p) => p.status === 'ACTIVE');
    const row = (await db.all(project?.id ?? '', 'rows'))[0];
    const base = `${BASE}/projects/${project?.id}/submittals/${row?.id}/attachments`;
    const form = new FormData();
    form.append('file', new File(['%PDF-1.4'], '../bad name<1>.pdf', { type: 'application/pdf' }));
    const created = await fetch(base, { method: 'POST', body: form, headers: as('u-eng') });
    expect(created.status).toBe(201);
    const attachment = (await created.json()) as {
      id: string;
      fileName: string;
      contentType: string;
    };
    expect(attachment.fileName).toBe('bad_name_1_.pdf');
    expect(attachment.contentType).toBe('application/pdf');

    const download = await fetch(`${base}/${attachment.id}`, { headers: as('u-viewer') });
    expect(download.headers.get('x-content-type-options')).toBe('nosniff');
    expect(download.headers.get('content-disposition')).toContain(
      "filename*=UTF-8''bad_name_1_.pdf",
    );

    const exe = new FormData();
    exe.append('file', new File(['x'], 'run.exe', { type: 'application/pdf' }));
    expect((await fetch(base, { method: 'POST', body: exe, headers: as('u-eng') })).status).toBe(
      400,
    );

    const remove = (user: string) =>
      fetch(`${base}/${attachment.id}`, { method: 'DELETE', headers: as(user) });
    expect((await remove('u-viewer')).status).toBe(403);
    expect((await remove('u-tm')).status).toBe(204);
  });
});

describe('M2: bounded request bodies', () => {
  it('refuses oversized strings and arrays', () => {
    const base = { type: 'CONCERN', title: 'x', status: 'OPEN' };
    expect(IssueCreateSchema.safeParse(base).success).toBe(true);
    expect(
      IssueCreateSchema.safeParse({ ...base, title: 'x'.repeat(MAX_SHORT_TEXT + 1) }).success,
    ).toBe(false);
    const codes = Array.from({ length: 51 }, (_, i) => `B${i}`);
    expect(IssueCreateSchema.safeParse({ ...base, buildingCodes: codes }).success).toBe(false);
    expect(MAX_FILTER_VALUES).toBeGreaterThan(0);
  });
});
