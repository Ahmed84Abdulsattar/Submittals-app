import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { kpiLatestCountsOfProjects } from '../../src/database';
import { startTestDatabase, type TestDatabase } from '../db/test-database';
import { loadVolume } from './volume';

/** The batched KPI counts (perf P1) equal the same read of one project at a time, in the same order per project. */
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

  it('returns, per project, exactly the rows of its own read; [] for no ids', async () => {
    for (const logType of ['SD', 'MS', 'AB'] as const) {
      const batched = await kpiLatestCountsOfProjects(db.prisma, { projectIds: ids, logType });
      const single = [];
      for (const projectId of ids) single.push(...(await kpiLatestCountsOfProjects(db.prisma, { projectIds: [projectId], logType })));
      expect(batched.length).toBeGreaterThan(0);
      expect(batched).toEqual(single);
    }
    expect(await kpiLatestCountsOfProjects(db.prisma, { projectIds: [], logType: 'SD' })).toEqual([]);
  });
});
