import { DataChecksSchema, ProjectUpdatesSchema } from '@innovo/contracts';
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

  it('refuses another query and a project that is not there', async () => {
    expect((await viewer.get(`/projects/${h.projectId}/updates?period=YEAR`)).status).toBe(400);
    expect((await viewer.get(`/projects/${crypto.randomUUID()}/data-checks`)).status).toBe(404);
  });
});
