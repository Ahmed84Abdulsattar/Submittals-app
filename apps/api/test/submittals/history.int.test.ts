import { SubmittalHistorySchema } from '@innovo/contracts';
import type { SubmittalRowData } from '@innovo/domain';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { SubmittalLog } from '../../src/modules/submittals';
import { purgeProjectCorrections } from '../../src/database';
import { asSystem } from '../db/system-actor';
import { startTestDatabase, type TestDatabase } from '../db/test-database';
import { record, startHarness, type Client, type Harness } from './support';

/** The history of a submittal (ADR-0024): who had it, and what later files changed, against real PostgreSQL. */
describe('submittal history (HTTP, PostgreSQL)', () => {
  let db: TestDatabase;
  let h: Harness;
  let viewer: Client;
  let log: SubmittalLog;

  const sync = (over: Partial<SubmittalRowData> = {}) =>
    log.applySync({
      projectId: h.projectId, logType: 'MS', source: 'UNIFIED', sourceFileId: h.fileId, syncRunId: crypto.randomUUID(),
      records: [record({ logType: 'MS', submittalRef: 'MS-001', dateReceivedFromSubcon: '2026-10-01', dateSubmitted: '2026-10-05', ...over })],
    });
  const pathOf = (id: string) => `/projects/${h.projectId}/submittals/${id}/history`;
  const history = async () => {
    const row = await db.prisma.submittalRow.findFirstOrThrow({ where: { projectId: h.projectId } });
    return SubmittalHistorySchema.parse((await viewer.get(pathOf(row.id))).body);
  };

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

  it('the first read and an unchanged file leave no changes; the open stage runs until today', async () => {
    await sync();
    await sync();
    const { stages, changes } = await history();
    expect(changes).toEqual([]);
    expect(stages.map((s) => [s.holder, s.to, s.days])).toEqual([['CONTRACTOR', '2026-10-05', 4], ['CONSULTANT', null, 14]]);
  });

  it('a file that changes a row leaves one entry per input column, without Overdue Days', async () => {
    await sync({ dateReturned: '2026-10-12', consultantCode: 'B', overdueDays: 9 });
    const { stages, changes } = await history();
    expect(stages.map((s) => [s.holder, s.days])).toEqual([['CONTRACTOR', 4], ['CONSULTANT', 7]]);
    expect(changes.map((c) => [c.rev, c.field, c.oldValue, c.newValue])).toEqual([
      [0, 'consultantCode', null, 'B'],
      [0, 'dateReturned', null, '2026-10-12'],
    ]);
    expect(changes[0]?.fileName).toMatch(/\.xlsx$/);
  });

  it('an unknown submittal is 404; the records cannot be changed and go with the project purge', async () => {
    expect((await viewer.get(pathOf(crypto.randomUUID()))).status).toBe(404);
    await expect(db.prisma.submittalChange.updateMany({ data: { field: 'title' } })).rejects.toThrow();
    await expect(db.prisma.submittalChange.deleteMany()).rejects.toThrow();
    await db.prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT set_config('app.user_role', 'SYSTEM', true)`;
      await purgeProjectCorrections(tx, h.projectId);
    });
    expect(await db.prisma.submittalChange.count()).toBe(0);
  });
});
