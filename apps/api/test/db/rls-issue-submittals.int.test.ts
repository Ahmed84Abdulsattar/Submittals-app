import pg from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { PrismaIssueLinkStore } from '../../src/modules/issues/infrastructure/prisma-issue-link.store';
import type { TransactionRunner } from '../../src/database';
import { countOf, inTransaction, seedRlsWorld, type Ctx, type Query, type RlsWorld } from './rls-world';
import { startTestDatabase, type TestDatabase } from './test-database';

const INSERT = `INSERT INTO issue_submittals (issue_id, project_id, log_type, submittal_ref) VALUES ($1, $2, 'MS', 'MS-9')`;
const COUNT = 'SELECT count(*)::int AS n FROM issue_submittals';
const refused = { code: '42501' };

/** Row-level security (ADR-0019, ADR-0017 A2): the issue is everyone's, the submittals it names are for the project's members. */
describe('row-level security of the submittals an issue names', () => {
  let db: TestDatabase;
  let app: pg.Client;
  let ids: RlsWorld;
  let issueId: string;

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
    const links = [ids.p1, ids.p2].map((projectId) => ({ projectId, logType: 'MS' as const, submittalRef: 'MS-1' }));
    issueId = (await db.prisma.issue.create({ data: { type: 'CONCERN', title: 'Crane', submittals: { create: links } } })).id;
  });

  const as = <T>(ctx: Ctx, work: (q: Query) => Promise<T>): Promise<T> => inTransaction(app, ctx, work);
  const engineer = () => ({ userId: ids.userA, role: 'ENGINEER' }) as const;

  it('shows nothing without a context, a member the links of their projects, an admin all', async () => {
    await as({}, async (q) => expect(await countOf(q, COUNT)).toBe(0));
    await as(engineer(), async (q) => expect(await countOf(q, COUNT)).toBe(1));
    await as({ userId: ids.admin, role: 'ADMIN' }, async (q) => expect(await countOf(q, COUNT)).toBe(2));
  });

  it('finds the issues of exactly one reference, in any case: "_" is a letter, not a wildcard', async () => {
    const other = { projectId: ids.p1, logType: 'SD' as const };
    await db.prisma.issueSubmittal.create({ data: { issueId, ...other, submittalRef: 'SD-ARC-001' } });
    const store = new PrismaIssueLinkStore({ current: () => db.prisma } as unknown as TransactionRunner);
    expect(await store.issuesOf({ ...other, submittalRef: 'sd-arc-001' })).toEqual([issueId]);
    expect(await store.issuesOf({ ...other, submittalRef: 'SD_ARC_001' })).toEqual([]);
  });

  it('lets a member add and take away links of their own projects only, and nobody change one in place', async () => {
    await as(engineer(), async (q) => {
      expect((await q(INSERT, [issueId, ids.p1])).rowCount).toBe(1);
      expect((await q('DELETE FROM issue_submittals')).rowCount).toBe(2);
    });
    await as(engineer(), async (q) => {
      await expect(q(INSERT, [issueId, ids.p2])).rejects.toMatchObject(refused);
    });
    await as({ userId: ids.admin, role: 'ADMIN' }, async (q) => {
      await expect(q(`UPDATE issue_submittals SET submittal_ref = 'x'`)).rejects.toMatchObject(refused);
    });
  });
});
