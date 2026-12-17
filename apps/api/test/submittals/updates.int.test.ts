import { DataChecksSchema, PortfolioUpdatesSchema, ProjectUpdatesSchema } from '@innovo/contracts';
import type { SubmittalRowData } from '@innovo/domain';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { SubmittalLog } from '../../src/modules/submittals';
import { asSystem } from '../db/system-actor';
import { startTestDatabase, type TestDatabase } from '../db/test-database';
import { record, startHarness, type Client, type Harness } from './support';

/** What the files changed and what is wrong in them (docs/05 section 18), against real PostgreSQL. */
describe('updates and data checks (HTTP, PostgreSQL)', () => {
  let db: TestDatabase;
  let h: Harness;
  let viewer: Client;
  let log: SubmittalLog;

  const row = (submittalRef: string, over: Partial<SubmittalRowData> = {}) =>
    record({ logType: 'SD', submittalRef, dateSubmitted: '2026-10-05', subcontractor: 'Al Nasr Metals', ...over });
  const sync = (records: ReturnType<typeof record>[]) =>
    log.applySync({ projectId: h.projectId, logType: 'SD', source: 'UNIFIED', sourceFileId: h.fileId, syncRunId: crypto.randomUUID(), records });
  const read = async (path: string) => (await viewer.get(`/projects/${h.projectId}/${path}`)).body;

  beforeAll(async () => {
    db = await startTestDatabase();
    h = await startHarness(db.url, db.prisma);
    viewer = (await h.user('VIEWER')).client;
    log = asSystem(h.app.get(SubmittalLog));
  }, 180_000);
  afterAll(async () => {
    await h?.close();
    await db?.stop();
  });

  it('an empty log has no file', async () => {
    expect(ProjectUpdatesSchema.parse(await read('updates?logType=SD'))).toEqual({ logType: 'SD', period: 'LATEST', lastFile: null, groups: [] });
  });

  it('compares the latest file with what was stored, and lists the mistakes it carries', async () => {
    await sync([row('SD-1'), row('SD-2'), row('SD-3', { subcontractor: 'Al Nsar Metals' })]);
    // The rows came a while ago, before the file below.
    await db.prisma.submittalRow.updateMany({ data: { createdAt: new Date('2026-01-01T00:00:00Z') } });
    await sync([row('SD-1', { consultantCode: 'B', dateReturned: '2026-10-12' }), row('SD-2', { consultantCode: 'C' })]);
    const updates = ProjectUpdatesSchema.parse(await read('updates?logType=SD&period=LATEST'));
    expect(updates.groups.map((g) => [g.id, g.items.map((i) => [i.submittalRef, i.before, i.after])])).toEqual([
      ['APPROVED', [['SD-1', null, 'B']]],
      ['REJECTED', [['SD-2', null, 'C']]],
      ['REMOVED', [['SD-3', null, null]]],
    ]);
    expect(updates.lastFile?.name).toMatch(/\.xlsx$/);
    expect(ProjectUpdatesSchema.parse(await read('updates?logType=AB')).groups).toEqual([]);

    const checks = DataChecksSchema.parse(await read('data-checks?logType=SD'));
    expect(checks.groups.map((g) => [g.id, g.items.map((i) => i.submittalRef)])).toEqual([['CODE_WITHOUT_RETURN_DATE', ['SD-2']]]);
    expect(checks.lookAlikes).toEqual([]);
  });

  it('counts what changed per project as the project itself does', async () => {
    const all = async (period: string) =>
      PortfolioUpdatesSchema.parse((await viewer.get(`/portfolio/updates?logType=SD&period=${period}`)).body);
    const own = ProjectUpdatesSchema.parse(await read('updates?logType=SD&period=WEEK'));
    const week = await all('WEEK');
    const line = week.projects.find((p) => p.projectId === h.projectId);
    expect(line?.listed).toBe(3);
    expect(line?.groups).toMatchObject(Object.fromEntries(own.groups.map((g) => [g.id, g.count])));
    expect(week.total.listed).toBe(week.projects.reduce((sum, p) => sum + p.listed, 0));
    expect((await viewer.get('/portfolio/updates?logType=SD&period=LATEST')).status).toBe(400);
  });

  it('pages through every counted row of one group and searches it, with references of 50 characters', async () => {
    const ref = (n: number) => `INN-I128-SUB-STR-B2-PODIUM-LEVEL-03-DRAWING-${String(n).padStart(6, '0')}`;
    const many = Array.from({ length: 130 }, (_, i) => row(ref(i + 1), { logType: 'MS', consultantCode: 'B', dateReturned: null }));
    await log.applySync({ projectId: h.projectId, logType: 'MS', source: 'UNIFIED', sourceFileId: h.fileId, syncRunId: crypto.randomUUID(), records: many });
    const page = async (path: string) => ProjectUpdatesSchema.parse(await read(`updates?logType=MS&group=NEW&${path}`)).groups.find((g) => g.id === 'NEW');
    const refs: string[] = [];
    for (let n = 1; n <= 6; n++) {
      const group = await page(`page=${n}`);
      expect([group?.count, group?.found]).toEqual([130, 130]);
      refs.push(...(group?.items.map((i) => i.submittalRef) ?? []));
    }
    expect(refs).toHaveLength(130);
    expect(new Set(refs).size).toBe(130);
    expect(await page('page=7')).toMatchObject({ count: 130, found: 130, items: [] });
    expect(await page('q=drawing-000130')).toMatchObject({ count: 130, found: 1, items: [{ submittalRef: ref(130) }] });

    const checks = DataChecksSchema.parse(await read('data-checks?logType=MS&group=CODE_WITHOUT_RETURN_DATE&page=6'));
    expect(checks.groups.find((g) => g.id === 'CODE_WITHOUT_RETURN_DATE')).toMatchObject({ count: 130, found: 130 });
    expect(checks.groups.find((g) => g.id === 'CODE_WITHOUT_RETURN_DATE')?.items).toHaveLength(5);
  });

  it('refuses another query and a project that is not there', async () => {
    expect((await viewer.get(`/projects/${h.projectId}/updates?period=YEAR`)).status).toBe(400);
    expect((await viewer.get(`/projects/${h.projectId}/updates?group=NEW&page=0`)).status).toBe(400);
    expect((await viewer.get(`/projects/${h.projectId}/data-checks?group=COPY`)).status).toBe(400);
    expect((await viewer.get(`/projects/${crypto.randomUUID()}/data-checks`)).status).toBe(404);
  });
});
