import pg from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { countOf, inTransaction, seedRlsWorld, type Ctx, type Query, type RlsWorld } from './rls-world';
import { startTestDatabase, type TestDatabase } from './test-database';

/** Row-level security (ADR-0019) of the tables added in December 2026: the Ideas board and the written month-end report. */
describe('row-level security of ideas and month-end reports', () => {
  let db: TestDatabase;
  let app: pg.Client;
  let ids: RlsWorld;
  let ideaId = '';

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
    const idea = await db.prisma.idea.create({ data: { title: 'One template', description: 'For all projects', authorId: ids.userA } });
    ideaId = idea.id;
    await db.prisma.ideaVote.create({ data: { ideaId, userId: ids.userA } });
    for (const projectId of [ids.p1, ids.p2]) {
      await db.prisma.monthReport.create({ data: { projectId, month: '2026-11', technicalIssues: 'draft text' } });
      await db.prisma.monthReportVersion.create({
        data: {
          projectId, month: '2026-10', version: 1, trigger: 'CLOSE', frozenBy: ids.admin,
          technicalIssues: '', actionsTaken: '', impactNotes: '', issues: [], checklist: [],
        },
      });
    }
  });

  const as = <T>(ctx: Ctx, work: (q: Query) => Promise<T>): Promise<T> => inTransaction(app, ctx, work);
  const refused = { code: '42501' };

  it('returns nothing without a context (fail closed)', async () => {
    await as({}, async (q) => {
      for (const table of ['ideas', 'idea_comments', 'idea_votes', 'month_reports', 'month_report_versions'])
        expect(await countOf(q, `SELECT count(*)::int AS n FROM ${table}`), table).toBe(0);
    });
  });

  it('every signed-in user reads ideas and votes, but votes only as themselves', async () => {
    await as({ userId: ids.userB, role: 'ENGINEER' }, async (q) => {
      expect(await countOf(q, 'SELECT count(*)::int AS n FROM ideas')).toBe(1);
      expect(await countOf(q, 'SELECT count(*)::int AS n FROM idea_votes')).toBe(1);
      expect((await q('DELETE FROM idea_votes WHERE user_id = $1', [ids.userA])).rowCount).toBe(0);
      expect((await q('INSERT INTO idea_votes (idea_id, user_id) VALUES ($1, $2)', [ideaId, ids.userB])).rowCount).toBe(1);
      expect((await q('DELETE FROM idea_votes WHERE user_id = $1', [ids.userB])).rowCount).toBe(1);
    });
    await as({ userId: ids.userB, role: 'ENGINEER' }, async (q) => {
      await expect(q('INSERT INTO idea_votes (idea_id, user_id) VALUES ($1, $2)', [ideaId, ids.admin])).rejects.toMatchObject(refused);
    });
  });

  it('drafts of the month-end report are for admins and the system only', async () => {
    await as({ userId: ids.userA, role: 'ENGINEER' }, async (q) => {
      expect(await countOf(q, 'SELECT count(*)::int AS n FROM month_reports')).toBe(0);
    });
    await as({ userId: ids.admin, role: 'ADMIN' }, async (q) => {
      expect(await countOf(q, 'SELECT count(*)::int AS n FROM month_reports')).toBe(2);
    });
  });

  it('a frozen report is read by the members of its project and written by nobody else than an admin', async () => {
    await as({ userId: ids.userA, role: 'ENGINEER' }, async (q) => {
      const found = await q('SELECT project_id::text AS p FROM month_report_versions');
      expect(found.rows.map((r: { p: string }) => r.p)).toEqual([ids.p1]);
      await expect(
        q(
          `INSERT INTO month_report_versions (project_id, month, version, trigger, technical_issues, actions_taken, impact_notes, issues, checklist, frozen_by)
           VALUES ($1, '2026-10', 2, 'RECLOSE', '', '', '', '[]', '[]', $2)`,
          [ids.p1, ids.userA],
        ),
      ).rejects.toMatchObject(refused);
    });
    await as({ userId: ids.admin, role: 'ADMIN' }, async (q) => {
      await expect(q("UPDATE month_report_versions SET impact_notes = 'x'")).rejects.toMatchObject(refused);
    });
  });

  it('an idea takes its comments and votes with it', async () => {
    await db.prisma.ideaComment.create({ data: { ideaId, authorId: ids.userB, text: 'Good' } });
    await as({ userId: ids.admin, role: 'ADMIN' }, async (q) => {
      expect((await q('DELETE FROM ideas')).rowCount).toBe(1);
      expect(await countOf(q, 'SELECT count(*)::int AS n FROM idea_votes')).toBe(0);
      expect(await countOf(q, 'SELECT count(*)::int AS n FROM idea_comments')).toBe(0);
    });
  });
});
