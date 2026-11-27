import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { kpiLatestCounts, kpiLatestCountsOfProjects } from '../../src/database';
import { startTestDatabase, type TestDatabase } from '../db/test-database';
import { loadVolume } from './volume';

/** The batched KPI counts (perf P1) equal the per-project reads they replace, in the same order per project. */
describe('kpiLatestCountsOfProjects', () => {
  let db: TestDatabase;
  let ids: string[] = [];

  beforeAll(async () => {
    db = await startTestDatabase();
    const author = await db.prisma.user.create({ data: { email: 'kpi@innovogroup.com', name: 'K', role: 'ADMIN', passwordHash: 'x' } });
    await loadVolume(db.ownerUrl, { projects: 3, rowsPerLog: 60, authorId: author.id });
    ids = (await db.prisma.project.findMany({ orderBy: { id: 'asc' }, select: { id: true } })).map((p) => p.id);
  }, 180_000);
  afterAll(async () => {
    await db?.stop();
  });

  it('returns, per project, exactly the rows of kpiLatestCounts; [] for no ids', async () => {
    for (const logType of ['SD', 'MS', 'AB'] as const) {
      const batched = await kpiLatestCountsOfProjects(db.prisma, { projectIds: ids, logType });
      const single = [];
      for (const projectId of ids) single.push(...(await kpiLatestCounts(db.prisma, { projectId, logType })).map((r) => ({ projectId, ...r })));
      expect(batched.length).toBeGreaterThan(0);
      expect(batched).toEqual(single);
    }
    expect(await kpiLatestCountsOfProjects(db.prisma, { projectIds: [], logType: 'SD' })).toEqual([]);
    expect(await kpiLatestCountsOfProjects(db.prisma, { projectIds: [ids[0] ?? ''], logType: 'SD' })).toEqual(
      (await kpiLatestCounts(db.prisma, { projectId: ids[0] ?? '', logType: 'SD' })).map((r) => ({ projectId: ids[0], ...r })));
  });
});
