import pg from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { inTransaction, seedRlsWorld, type Ctx, type Query, type RlsWorld } from './rls-world';
import { startTestDatabase, type TestDatabase } from './test-database';

/**
 * Row-level security of the owner rule of 21 Dec 2026: every signed-in session reads and inserts issues and lessons at
 * this level; who may create them is the API's permission (issues:write / lessons:write: engineers, Technical Managers and
 * admins, never a viewer, test/security/issue-lesson-edits.int.test.ts); only an admin updates or deletes an issue; a lesson is deleted by an admin, or by its author while it is a draft or returned.
 */
describe('row-level security of issue and lesson edits', () => {
  let db: TestDatabase;
  let app: pg.Client;
  let ids: RlsWorld;

  beforeAll(async () => {
    db = await startTestDatabase();
    app = new pg.Client({ connectionString: db.url });
    await app.connect();
  }, 180_000);
  afterAll(async () => {
    await app?.end();
    await db?.stop();
  });
  beforeEach(async () => {
    await db.reset();
    ids = await seedRlsWorld(db);
  });

  const as = <T>(ctx: Ctx, work: (q: Query) => Promise<T>): Promise<T> => inTransaction(app, ctx, work);
  const engineer = (): Ctx => ({ userId: ids.userA, role: 'ENGINEER' });
  const admin = (): Ctx => ({ userId: ids.admin, role: 'ADMIN' });
  const lesson = (status: 'DRAFT' | 'IN_REVIEW' | 'CHANGES_REQUESTED' | 'APPROVED', authorId = ids.userA) =>
    db.prisma.lesson.create({
      data: { title: 'Crane', date: new Date('2026-10-01'), description: 'd', recommendation: 'r', authorId, status, reviewNote: status === 'CHANGES_REQUESTED' ? 'n' : null },
    });

  it('a signed-in user creates and reads issues, but updates or deletes none; an admin does both', async () => {
    const { id } = await db.prisma.issue.create({ data: { type: 'CONCERN', title: 'Crane clash', createdBy: ids.userA } });
    await as(engineer(), async (q) => {
      expect((await q(`INSERT INTO issues (type, title) VALUES ('CONCERN', 'New')`)).rowCount).toBe(1);
      expect((await q('SELECT id FROM issues WHERE id = $1', [id])).rowCount).toBe(1);
      // Refused rows are invisible to UPDATE and DELETE: nothing changes, nothing is removed.
      expect((await q(`UPDATE issues SET status = 'CLOSED' WHERE id = $1`, [id])).rowCount).toBe(0);
      expect((await q('DELETE FROM issues WHERE id = $1', [id])).rowCount).toBe(0);
    });
    await as(admin(), async (q) => {
      expect((await q(`UPDATE issues SET status = 'CLOSED' WHERE id = $1`, [id])).rowCount).toBe(1);
      expect((await q('DELETE FROM issues WHERE id = $1', [id])).rowCount).toBe(1);
    });
  });

  it('a lesson is deleted by its author only while a draft or returned, by another user never, by an admin always', async () => {
    const draft = await lesson('DRAFT');
    const returned = await lesson('CHANGES_REQUESTED');
    const inReview = await lesson('IN_REVIEW');
    const approved = await lesson('APPROVED');
    const othersDraft = await lesson('DRAFT', ids.userB);
    const editable = await lesson('DRAFT');
    const del = (q: Query, id: string) => q('DELETE FROM lessons WHERE id = $1', [id]);
    await as(engineer(), async (q) => {
      expect((await del(q, draft.id)).rowCount).toBe(1);
      expect((await del(q, returned.id)).rowCount).toBe(1);
      expect((await del(q, inReview.id)).rowCount).toBe(0);
      expect((await del(q, approved.id)).rowCount).toBe(0);
      expect((await del(q, othersDraft.id)).rowCount).toBe(0);
      // Edits stay open at this level: authors edit drafts, anyone proposes a change (the API applies the review rules).
      expect((await q('UPDATE lessons SET title = $2 WHERE id = $1', [editable.id, 'Tower crane'])).rowCount).toBe(1);
    });
    await as(admin(), async (q) => {
      for (const { id } of [inReview, approved, othersDraft]) expect((await del(q, id)).rowCount).toBe(1);
    });
  });
});
