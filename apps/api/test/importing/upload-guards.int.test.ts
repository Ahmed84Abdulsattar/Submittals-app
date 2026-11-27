import { buildUnifiedWorkbook, msSampleRows } from '@innovo/importer/fixtures';
import { UNIFIED_MS_V1 } from '@innovo/importer';
import type { INestApplication } from '@nestjs/common';
import request, { type Test } from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { startTestDatabase, type TestDatabase } from '../db/test-database';
import { NEW_PASSWORD, adminClient, type TestApp } from '../http/test-app';
import { startImportingApp } from './app';

const workbook = Buffer.from(
  buildUnifiedWorkbook({
    profile: UNIFIED_MS_V1,
    header: { name: 'Guard Tower', code: 'i901', client: 'C', consultant: 'K', mainContractor: 'M', reviewDaysRev0: 14, reviewDaysResubmission: 14 },
    rows: msSampleRows().slice(0, 30),
  }),
);

/** Security review L6 (multipart limits) and L7 (workbooks parsed in a bounded worker-thread pool), real HTTP. */
describe('log upload guards (HTTP, PostgreSQL, worker threads)', () => {
  let db: TestDatabase;
  let testApp: TestApp;
  let post: (path: string) => Test;

  beforeAll(async () => {
    db = await startTestDatabase();
    testApp = await startImportingApp(db.url);
    await adminClient(testApp, db.prisma);
    const server = testApp.app.getHttpServer() as ReturnType<INestApplication['getHttpServer']>;
    const login = await request(server).post('/api/auth/login').send({ email: 'admin@innovogroup.com', password: NEW_PASSWORD });
    const pairs = ((login.headers['set-cookie'] as unknown as string[] | undefined) ?? []).map((l) => l.split(';')[0] ?? '');
    const csrf = decodeURIComponent(pairs.find((p) => p.startsWith('innovo_csrf='))?.split('=')[1] ?? '');
    post = (path) => request(server).post(`/api${path}`).set('Cookie', pairs.join('; ')).set('x-csrf-token', csrf);
  });
  afterAll(async () => {
    await testApp?.close();
    await db?.stop();
  });

  it('refuses a form with too many files, too many fields or a long field with a 400 naming the limit (L6)', async () => {
    const twoFiles = await post('/imports/analyse').attach('file', workbook, 'a.xlsx').attach('file', workbook, 'b.xlsx');
    const fields = post('/imports/analyse');
    for (const name of ['a', 'b', 'c', 'd']) void fields.field(name, 'x');
    const manyFields = await fields.attach('file', workbook, 'a.xlsx');
    const longField = await post('/source-files/upload').field('logType', 'M'.repeat(500)).attach('file', workbook, 'a.xlsx');
    const expected: [typeof twoFiles, string][] = [[twoFiles, 'LIMIT_FILE_COUNT'], [manyFields, 'LIMIT_FIELD_COUNT'], [longField, 'LIMIT_FIELD_VALUE']];
    for (const [reply, rule] of expected) {
      expect(reply.status, rule).toBe(400);
      expect(reply.body, rule).toMatchObject({ code: 'VALIDATION_FAILED', errors: [{ code: rule }] });
    }
  });

  it('parses in worker threads and answers 429 with Retry-After once every thread and queue place is taken (L7)', async () => {
    const replies = await Promise.all(Array.from({ length: 12 }, () => post('/imports/analyse').attach('file', workbook, 'log.xlsx')));
    const statuses = replies.map((r) => r.status);
    expect(statuses.filter((s) => s === 200).length).toBeGreaterThanOrEqual(1);
    const busy = replies.filter((r) => r.status === 429);
    expect(busy.length).toBeGreaterThanOrEqual(1);
    expect(statuses.every((s) => s === 200 || s === 429)).toBe(true);
    expect(busy[0]?.headers['retry-after']).toBe('5');
    expect(busy[0]?.body).toMatchObject({ code: 'TOO_MANY_REQUESTS', errors: [{ code: 'WORKBOOK_READER_BUSY' }] });
    const later = await post('/imports/analyse').attach('file', workbook, 'log.xlsx');
    expect(later.body).toMatchObject({ outcome: 'READY', format: 'UNIFIED', counts: { rows: 30 } });
  });
});
