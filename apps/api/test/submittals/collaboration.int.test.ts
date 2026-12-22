import { readdirSync } from 'node:fs';
import { join } from 'node:path';
import { AttachmentListSchema, AttachmentSchema, MAX_ATTACHMENT_BYTES, SubmittalCommentPageSchema, SubmittalCommentSchema } from '@innovo/contracts';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { SubmittalLog } from '../../src/modules/submittals';
import { startTestDatabase, type TestDatabase } from '../db/test-database';
import { record, startHarness, type Client, type Harness } from './support';
import { buildMsSampleWorkbook } from '@innovo/importer/fixtures';
import { asSystem } from '../db/system-actor';

const PDF = Buffer.from('%PDF-1.4 test');
const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00]);

/** App-only comments and attachments (always allowed, safe downloads) against real PostgreSQL and the local storage adapter. */
describe('comments and attachments (HTTP, PostgreSQL, local storage)', () => {
  let db: TestDatabase;
  let h: Harness;
  let engineer: Client;
  let other: Client;
  let viewer: Client;
  let tm: Client;
  let rowId = '';
  const base = () => `/projects/${h.projectId}/submittals/${rowId}`;
  const storedFiles = (): string[] => {
    try {
      return readdirSync(join(h.storagePath, 'attachments', h.projectId, rowId));
    } catch {
      return [];
    }
  };

  beforeAll(async () => {
    db = await startTestDatabase();
    h = await startHarness(db.url, db.prisma);
    engineer = (await h.user('ENGINEER')).client;
    other = (await h.user('ENGINEER')).client;
    viewer = (await h.user('VIEWER')).client;
    tm = (await h.user('TECHNICAL_MANAGER')).client;
    await asSystem(h.app.get(SubmittalLog)).applySync({
      projectId: h.projectId, logType: 'SD', source: 'UNIFIED', sourceFileId: h.fileId, syncRunId: crypto.randomUUID(),
      records: [record({ submittalRef: 'SD-001', dateSubmitted: '2026-09-01' })],
    });
    rowId = (await db.prisma.submittalRow.findFirstOrThrow({ where: { projectId: h.projectId } })).id;
  });
  afterAll(async () => {
    await h?.close();
    await db?.stop();
  });

  it('adds and lists comments with the author from the session, the latest page first, oldest to newest inside it', async () => {
    const reply = await engineer.post(`${base()}/comments`, { body: 'Please check the sample location.' });
    expect(reply.status).toBe(201);
    const comment = SubmittalCommentSchema.parse(reply.body);
    expect(comment.author.name).toBe('User ENGINEER');
    await other.post(`${base()}/comments`, { body: 'Second comment' });
    const page = SubmittalCommentPageSchema.parse((await viewer.get(`${base()}/comments`)).body);
    expect(page.items.map((c) => c.body)).toEqual(['Please check the sample location.', 'Second comment']);
    expect(page).toMatchObject({ page: 1, pageSize: 50, total: 2, totalPages: 1 });
  });

  it('pages comments back from the newest, and refuses a query it does not know', async () => {
    const read = async (query: string) => SubmittalCommentPageSchema.parse((await viewer.get(`${base()}/comments?${query}`)).body);
    const latest = await read('pageSize=1');
    expect(latest.items.map((c) => c.body)).toEqual(['Second comment']);
    expect(latest).toMatchObject({ page: 1, pageSize: 1, total: 2, totalPages: 2 });
    expect((await read('pageSize=1&page=2')).items.map((c) => c.body)).toEqual(['Please check the sample location.']);
    expect((await read('pageSize=1&page=3')).items).toEqual([]);
    for (const bad of ['page=0', 'pageSize=201', 'sort=-createdAt'])
      expect((await viewer.get(`${base()}/comments?${bad}`)).body, bad).toMatchObject({ code: 'VALIDATION_FAILED' });
  });

  it('refuses viewers, empty bodies, unknown fields and unknown rows', async () => {
    expect((await viewer.post(`${base()}/comments`, { body: 'Read only user' })).body).toMatchObject({ code: 'FORBIDDEN' });
    expect((await engineer.post(`${base()}/comments`, { body: '' })).body).toMatchObject({ code: 'VALIDATION_FAILED' });
    expect((await engineer.post(`${base()}/comments`, { body: 'x', author: 'someone else' })).body).toMatchObject({ code: 'VALIDATION_FAILED' });
    for (const id of ['nope', crypto.randomUUID()])
      expect((await engineer.post(`/projects/${h.projectId}/submittals/${id}/comments`, { body: 'x' })).body).toMatchObject({ code: 'NOT_FOUND' });
  });

  it('uploads, lists, downloads safely and deletes an attachment (uploader)', async () => {
    const reply = await engineer.upload(`${base()}/attachments`, { name: '../../sample plan.pdf', bytes: PDF, type: 'application/pdf' });
    expect(reply.status).toBe(201);
    const attachment = AttachmentSchema.parse(reply.body);
    expect(attachment).toMatchObject({ fileName: 'sample_plan.pdf', contentType: 'application/pdf', sizeBytes: PDF.length, uploadedBy: { name: 'User ENGINEER' } });
    expect(attachment.downloadUrl).toBe(`/api/projects/${h.projectId}/submittals/${rowId}/attachments/${attachment.id}`);
    expect(storedFiles()).toEqual([attachment.id]);
    expect(AttachmentListSchema.parse((await viewer.get(`${base()}/attachments`)).body).items.map((a) => a.id)).toEqual([attachment.id]);

    const download = await viewer.get(`${base()}/attachments/${attachment.id}`);
    expect(download.status).toBe(200);
    expect(download.bytes.equals(PDF)).toBe(true);
    expect(download.headers['content-type']).toBe('application/pdf');
    expect(download.headers['x-content-type-options']).toBe('nosniff');
    expect(download.headers['content-disposition']).toBe(`attachment; filename="sample_plan.pdf"; filename*=UTF-8''sample_plan.pdf`);

    expect((await viewer.del(`${base()}/attachments/${attachment.id}`)).body).toMatchObject({ code: 'FORBIDDEN' });
    expect((await other.del(`${base()}/attachments/${attachment.id}`)).body).toMatchObject({ code: 'FORBIDDEN' });
    expect((await engineer.del(`${base()}/attachments/${attachment.id}`)).status).toBe(204);
    expect(storedFiles()).toEqual([]);
    expect((await viewer.get(`${base()}/attachments/${attachment.id}`)).body).toMatchObject({ code: 'NOT_FOUND' });
  });

  it('lets a Technical Manager or an admin delete another user attachment', async () => {
    for (const deleter of [tm, h.admin]) {
      const made = AttachmentSchema.parse((await engineer.upload(`${base()}/attachments`, { name: 'note.txt', bytes: Buffer.from('hello'), type: 'text/plain' })).body);
      expect((await deleter.del(`${base()}/attachments/${made.id}`)).status).toBe(204);
    }
  });

  it('takes the content type from the extension, never from the client', async () => {
    const reply = await engineer.upload(`${base()}/attachments`, { name: 'photo.PNG', bytes: PNG, type: '' });
    const attachment = AttachmentSchema.parse(reply.body);
    expect(attachment.contentType).toBe('image/png');
    expect((await viewer.get(`${base()}/attachments/${attachment.id}`)).headers['content-type']).toBe('image/png');
    await engineer.del(`${base()}/attachments/${attachment.id}`);
  });

  it('refuses a file type off the allow-list, a wrong declaration, a missing file and a file that is too large', async () => {
    const refused = [
      await engineer.upload(`${base()}/attachments`, { name: 'run.exe', bytes: Buffer.from('MZ'), type: 'application/x-msdownload' }),
      await engineer.upload(`${base()}/attachments`, { name: 'page.pdf', bytes: Buffer.from('x'), type: 'text/html' }),
      await engineer.upload(`${base()}/attachments`, { name: 'huge.pdf', bytes: Buffer.alloc(MAX_ATTACHMENT_BYTES + 1), type: 'application/pdf' }),
      await engineer.post(`${base()}/attachments`, {}),
    ];
    for (const reply of refused) expect(reply.body).toMatchObject({ code: 'VALIDATION_FAILED' });
    expect((await viewer.upload(`${base()}/attachments`, { name: 'a.pdf', bytes: PDF, type: 'application/pdf' })).body).toMatchObject({ code: 'FORBIDDEN' });
    expect(storedFiles()).toEqual([]);
  });

  it('refuses with 415 bytes that are not the type of the name, macros and text that is not UTF-8 (M3)', async () => {
    const cases: [string, Buffer, string][] = [
      ['plan.pdf', Buffer.from('<html><script>alert(1)</script>'), 'CONTENT_MISMATCH'],
      ['photo.jpg', PNG, 'CONTENT_MISMATCH'],
      ['book.xlsx', Buffer.concat([Buffer.from([0x50, 0x4b, 0x03, 0x04]), Buffer.from('xl/vbaProject.bin')]), 'MACRO_ENABLED'],
      ['notes.txt', Buffer.from([0xff, 0xfe, 0x41, 0x00]), 'TEXT_NOT_PLAIN'],
    ];
    for (const [name, bytes, rule] of cases) {
      const reply = await engineer.upload(`${base()}/attachments`, { name, bytes });
      expect(reply.status).toBe(415);
      expect(reply.body).toMatchObject({ code: 'UNSUPPORTED_MEDIA_TYPE', errors: [{ path: 'file', code: rule }] });
    }
    const xlsx = Buffer.from(buildMsSampleWorkbook());
    const made = AttachmentSchema.parse((await engineer.upload(`${base()}/attachments`, { name: 'log.xlsx', bytes: xlsx })).body);
    await engineer.del(`${base()}/attachments/${made.id}`);
    expect(storedFiles()).toEqual([]);
  });

  it('limits the multipart form: one file, few and short fields (L6)', async () => {
    const path = `${base()}/attachments`;
    const twoFiles = await engineer.upload(path, { name: 'a.pdf', bytes: PDF, copies: 2 });
    const manyFields = await engineer.upload(path, { name: 'a.pdf', bytes: PDF, fields: { a: '1', b: '2', c: '3' } });
    const longField = await engineer.upload(path, { name: 'a.pdf', bytes: PDF, fields: { note: 'x'.repeat(2000) } });
    for (const reply of [twoFiles, manyFields, longField]) {
      expect(reply.status).toBe(400);
      expect(reply.body).toMatchObject({ code: 'VALIDATION_FAILED' });
    }
    const huge = await engineer.upload(path, { name: 'huge.pdf', bytes: Buffer.alloc(MAX_ATTACHMENT_BYTES + 2), type: 'application/pdf' });
    expect(huge).toMatchObject({ status: 413, body: { code: 'PAYLOAD_TOO_LARGE' } });
    expect(storedFiles()).toEqual([]);
  });

  it('audits attachment uploads and deletes and comment creation (L5)', async () => {
    const made = AttachmentSchema.parse((await engineer.upload(`${base()}/attachments`, { name: 'audit.pdf', bytes: PDF })).body);
    expect((await tm.del(`${base()}/attachments/${made.id}`)).status).toBe(204);
    const comment = SubmittalCommentSchema.parse((await engineer.post(`${base()}/comments`, { body: 'Audited comment' })).body);
    const entries = await db.prisma.auditLog.findMany({
      where: { entityId: { in: [made.id, comment.id] } },
      orderBy: { createdAt: 'asc' },
    });
    const detail = { submittalId: rowId, fileName: 'audit.pdf', contentType: 'application/pdf', sizeBytes: PDF.length };
    expect(entries.map(({ projectId, action, entityType, before, after }) => ({ projectId, action, entityType, before, after }))).toEqual([
      { projectId: h.projectId, action: 'attachment.uploaded', entityType: 'attachment', before: null, after: detail },
      { projectId: h.projectId, action: 'attachment.deleted', entityType: 'attachment', before: detail, after: null },
      { projectId: h.projectId, action: 'comment.created', entityType: 'comment', before: null, after: { submittalId: rowId } },
    ]);
    expect(entries[0]?.actorId).not.toBe(entries[1]?.actorId);
    expect(entries[0]?.actorId).toBe(entries[2]?.actorId);
  });

  it('answers 404 for attachments of an unknown row and of another row', async () => {
    const path = `/projects/${h.projectId}/submittals/${crypto.randomUUID()}/attachments`;
    expect((await engineer.upload(path, { name: 'a.pdf', bytes: PDF, type: 'application/pdf' })).body).toMatchObject({ code: 'NOT_FOUND' });
    expect((await viewer.get(path)).status).toBe(404);
    expect((await viewer.get(`${base()}/attachments/${crypto.randomUUID()}`)).status).toBe(404);
    expect((await viewer.get(`${base()}/attachments/not-a-uuid`)).status).toBe(404);
  });
});
