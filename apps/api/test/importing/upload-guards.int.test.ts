import { buildUnifiedWorkbook, msSampleRows } from '@innovo/importer/fixtures';
import { UNIFIED_MS_V1 } from '@innovo/importer';
import type { INestApplication } from '@nestjs/common';
import request, { type Test } from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { WORKBOOK_READER } from '../../src/modules/importing/application/workbook-jobs';
import { WorkbookThreadPool, defaultPoolOptions } from '../../src/modules/importing/infrastructure/workbook-thread-pool';
import { loadConfig } from '../../src/platform/config';
import { startTestDatabase, type TestDatabase } from '../db/test-database';
import { CreatedUserSchema } from '@innovo/contracts';
import { NEW_PASSWORD, adminClient, type TestApp, type TestClient } from '../http/test-app';
import { signInFirstTime } from '../support/sign-in';
import { bootAppModule } from '../support/boot-app';
import { REPORT_DATE_CLOCK, startImportingApp } from './app';

const workbook = Buffer.from(
  buildUnifiedWorkbook({
    profile: UNIFIED_MS_V1,
    header: { name: 'Guard Tower', code: 'i901', client: 'C', consultant: 'K', mainContractor: 'M', reviewDaysRev0: 14, reviewDaysResubmission: 14 },
    rows: msSampleRows().slice(0, 30),
  }),
);

type Post = (path: string) => Test;

/** Signs `email` (permanent password) in on `app` and returns a POST with its session cookie and CSRF header. */
async function signedInPost(app: INestApplication, email = 'admin@innovogroup.com'): Promise<Post> {
  const server = app.getHttpServer() as ReturnType<INestApplication['getHttpServer']>;
  const login = await request(server).post('/api/auth/login').send({ email, password: NEW_PASSWORD });
  const pairs = ((login.headers['set-cookie'] as unknown as string[] | undefined) ?? []).map((l) => l.split(';')[0] ?? '');
  const csrf = decodeURIComponent(pairs.find((p) => p.startsWith('innovo_csrf='))?.split('=')[1] ?? '');
  return (path) => request(server).post(`/api${path}`).set('Cookie', pairs.join('; ')).set('x-csrf-token', csrf);
}

/** Admins created by `admin`, signed in once so their password is permanent: each user uploads one file at a time. */
async function moreAdmins(testApp: TestApp, admin: TestClient, count: number): Promise<string[]> {
  const emails: string[] = [];
  for (let i = 0; i < count; i += 1) {
    const email = `uploader${i}@innovogroup.com`;
    const created = CreatedUserSchema.parse((await admin.post('/users', { email, name: `Uploader ${i}`, role: 'ADMIN' })).body);
    await signInFirstTime(testApp.client(), email, created.temporaryPassword);
    emails.push(email);
  }
  return emails;
}

/** The whole API on the same database with a one-thread workbook pool that queues nothing. */
function startWithTinyPool(databaseUrl: string): Promise<INestApplication> {
  const config = loadConfig({
    DATABASE_URL: databaseUrl,
    SESSION_SECRET: 'a-very-long-random-session-secret-0123456789',
    LOGIN_RATE_LIMIT_PER_IP: '10000',
    LOG_LEVEL: 'silent',
    API_DOCS_ENABLED: 'false',
  });
  const pool = new WorkbookThreadPool({ ...defaultPoolOptions(), size: 1, maxQueue: 0 });
  return bootAppModule(config, { clock: REPORT_DATE_CLOCK, configure: (builder) => builder.overrideProvider(WORKBOOK_READER).useValue(pool) });
}

/**
 * Log uploads are bounded twice. Multipart limits (files, fields, field length) and the upload gate (at most
 * UPLOAD_MAX_CONCURRENT uploads buffered at once per process, then 503 before the body is read) protect memory; the
 * worker-thread pool (threads plus a short queue, then 429) protects the CPU for every route that parses a workbook
 * (analyse, commit, legacy, restore), so it also refuses when the uploads alone stay under the gate.
 */
describe('log upload guards (HTTP, PostgreSQL, worker threads)', () => {
  let db: TestDatabase;
  let testApp: TestApp;
  let post: Post;
  let uploaders: string[];

  beforeAll(async () => {
    db = await startTestDatabase();
    testApp = await startImportingApp(db.url);
    const admin = await adminClient(testApp, db.prisma);
    post = await signedInPost(testApp.app);
    uploaders = await moreAdmins(testApp, admin, 3);
  });
  afterAll(async () => {
    await testApp?.close();
    await db?.stop();
  });

  it('refuses a form with too many files, too many fields or a long field with a 400 naming the limit', async () => {
    const twoFiles = await post('/imports/analyse').attach('file', workbook, 'a.xlsx').attach('file', workbook, 'b.xlsx');
    const fields = post('/imports/analyse');
    for (const name of ['a', 'b', 'c', 'd']) void fields.field(name, 'x');
    const manyFields = await fields.attach('file', workbook, 'a.xlsx');
    const longField = await post('/imports/analyse').field('note', 'M'.repeat(500)).attach('file', workbook, 'a.xlsx');
    const expected: [typeof twoFiles, string][] = [[twoFiles, 'LIMIT_FILE_COUNT'], [manyFields, 'LIMIT_FIELD_COUNT'], [longField, 'LIMIT_FIELD_VALUE']];
    for (const [reply, rule] of expected) {
      expect(reply.status, rule).toBe(400);
      expect(reply.body, rule).toMatchObject({ code: 'VALIDATION_FAILED', errors: [{ code: rule }] });
    }
  });

  it('of 12 uploads at once (4 users, 3 each) some pass and the rest get 503 SERVICE_BUSY with Retry-After 5; a later upload reads normally', async () => {
    // One upload per user at a time and 3 per process: a user's second upload is refused, and so is a fourth user's first.
    const posts = [post, ...(await Promise.all(uploaders.map((email) => signedInPost(testApp.app, email))))];
    const replies = await Promise.all(posts.flatMap((p) => Array.from({ length: 3 }, () => p('/imports/analyse').attach('file', workbook, 'log.xlsx'))));
    const statuses = replies.map((r) => r.status);
    expect(statuses.filter((s) => s === 200).length).toBeGreaterThanOrEqual(1);
    const busy = replies.filter((r) => r.status === 503);
    expect(busy.length).toBeGreaterThanOrEqual(1);
    expect(statuses.every((s) => s === 200 || s === 503), statuses.join()).toBe(true);
    expect(busy[0]?.headers['retry-after']).toBe('5');
    expect(busy[0]?.body).toMatchObject({ code: 'SERVICE_BUSY' });
    const later = await post('/imports/analyse').attach('file', workbook, 'log.xlsx');
    expect(later.body).toMatchObject({ outcome: 'READY', format: 'UNIFIED', counts: { rows: 30 } });
  });

  it('parses in worker threads and answers 429 with Retry-After once every thread and queue place is taken', async () => {
    const tiny = await startWithTinyPool(db.url);
    try {
      // Three users' uploads pass the upload gate; one thread and no queue place take only one of them at a time.
      const posts = await Promise.all(uploaders.map((email) => signedInPost(tiny, email)));
      const replies = await Promise.all(posts.map((p) => p('/imports/analyse').attach('file', workbook, 'log.xlsx')));
      const statuses = replies.map((r) => r.status);
      expect(statuses.filter((s) => s === 200).length).toBeGreaterThanOrEqual(1);
      const busy = replies.filter((r) => r.status === 429);
      expect(busy.length, statuses.join()).toBeGreaterThanOrEqual(1);
      expect(statuses.every((s) => s === 200 || s === 429), statuses.join()).toBe(true);
      expect(busy[0]?.headers['retry-after']).toBe('5');
      expect(busy[0]?.body).toMatchObject({ code: 'TOO_MANY_REQUESTS', errors: [{ code: 'WORKBOOK_READER_BUSY' }] });
      const later = await (posts[0] ?? post)('/imports/analyse').attach('file', workbook, 'log.xlsx');
      expect(later.body).toMatchObject({ outcome: 'READY', format: 'UNIFIED', counts: { rows: 30 } });
    } finally {
      await tiny.close();
    }
  });
});
