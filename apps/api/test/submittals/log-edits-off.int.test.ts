import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { SubmittalLog } from '../../src/modules/submittals';
import { startTestDatabase, type TestDatabase } from '../db/test-database';
import { asSystem } from '../db/system-actor';
import { bodyOf, fillPath, operations } from '../security/operations';
import { record, startHarness, type Client, type Harness } from './support';

/**
 * ALLOW_LOG_EDITS=false (ADR-0012 kill switch), set the way a deployment sets it: in the environment the app starts with.
 * Every write operation of the contract that needs `submittal:correct` is refused with 403 LOG_EDITS_DISABLED, a new
 * one included without editing this file; reads, comments and the corrections already in effect stay.
 */
describe('log edits switched off by the deployment (HTTP, PostgreSQL)', () => {
  let db: TestDatabase;
  let h: Harness;
  let tm: Client;
  let submittalId = '';
  let correctionId = '';
  const writes = operations().filter((op) => op.permission === 'submittal:correct' && op.method !== 'get');

  beforeAll(async () => {
    db = await startTestDatabase();
    h = await startHarness(db.url, db.prisma, { allowLogEdits: false });
    const { client, id: tmId } = await h.user('TECHNICAL_MANAGER');
    tm = client;
    const log = asSystem(h.app.get(SubmittalLog));
    const records = [record({ submittalRef: 'SD-020', dateSubmitted: '2026-09-01', remarks: 'excel text' })];
    await log.applySync({ projectId: h.projectId, logType: 'SD', source: 'UNIFIED', sourceFileId: h.fileId, syncRunId: crypto.randomUUID(), records });
    submittalId = (await db.prisma.submittalRow.findFirstOrThrow({ where: { projectId: h.projectId, submittalRef: 'SD-020' } })).id;
    // A correction made while edits were still allowed (written directly: the app refuses to create one now).
    const correction = await db.prisma.correction.create({
      data: { projectId: h.projectId, submittalId, field: 'remarks', excelValue: 'excel text', correctedValue: 'TM text', reason: 'Made before the switch.', createdBy: tmId },
    });
    correctionId = correction.id;
  });
  afterAll(async () => {
    await h?.close();
    await db?.stop();
  });

  it('finds the correction write operations in the contract (create, withdraw, resolve)', () => {
    expect(writes.map((op) => op.key).sort()).toEqual([
      'POST /projects/{projectId}/corrections/{correctionId}/resolve',
      'POST /projects/{projectId}/corrections/{correctionId}/withdraw',
      'POST /projects/{projectId}/submittals/{submittalId}/corrections',
    ]);
  });

  it('refuses each of them with 403 LOG_EDITS_DISABLED for the Technical Manager', async () => {
    const values = { projectId: h.projectId, submittalId, correctionId };
    for (const op of writes) {
      expect(op.method, `${op.key}: the client of this test sends POST and DELETE only`).toMatch(/^(post|delete)$/);
      const path = fillPath(op.path, values);
      const reply = op.method === 'delete' ? await tm.del(path) : await tm.post(path, bodyOf(op));
      expect(reply.status, op.key).toBe(403);
      expect(reply.body, op.key).toMatchObject({ code: 'LOG_EDITS_DISABLED' });
    }
    const stored = await db.prisma.correction.findUniqueOrThrow({ where: { id: correctionId } });
    expect(stored.status).toBe('ACTIVE');
  });

  it('keeps reads and comments working', async () => {
    expect((await tm.get(`/projects/${h.projectId}/corrections`)).status).toBe(200);
    expect((await tm.get(`/projects/${h.projectId}/submittals/${submittalId}`)).status).toBe(200);
    const comment = await tm.post(`/projects/${h.projectId}/submittals/${submittalId}/comments`, { body: 'Still allowed' });
    expect(comment.status).toBe(201);
  });
});
