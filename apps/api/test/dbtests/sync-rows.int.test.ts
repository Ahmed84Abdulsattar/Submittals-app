import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createPrismaClient, touchSubmittalRows } from '../../src/database';
import { startTestDatabase, type TestDatabase } from '../db/test-database';
import { ID, insertWorld } from './world';

/**
 * touchSubmittalRows (risk R-PERF5): the set-based "touch" writes exactly what the per-row update wrote, for every row
 * given, and nothing else; [] sends no statement; it also works on the runtime login under row-level security (SYSTEM, as
 * the worker's sync). Runs only in a machine slot (integration).
 */
describe('touchSubmittalRows', () => {
  let db: TestDatabase;

  beforeAll(async () => {
    db = await startTestDatabase();
    await insertWorld(db.ownerUrl);
  }, 180_000);
  afterAll(async () => {
    await db?.stop();
  });

  const read = () => db.prisma.submittalRow.findUniqueOrThrow({ where: { id: ID.row } });

  it('sets file, run, sheet, row number, warnings and updated_at; leaves every Excel value as it was', async () => {
    const before = await read();
    const other = await db.prisma.sourceFile.findFirstOrThrow({ where: { NOT: { id: ID.file } } });
    const run = await db.prisma.syncRun.create({ data: { fileId: other.id, projectId: ID.project, logType: 'MS', trigger: 'UPLOAD', status: 'RUNNING' } });
    await touchSubmittalRows(db.prisma, [{ id: ID.row, sourceFileId: other.id, syncRunId: run.id, sheet: 'MS Log (2)', rowNumber: 42,
      warnings: ['DATE_ORDER', 'has "quotes", commas and \u{1F6A7}'] }]);
    const after = await read();
    expect({ file: after.sourceFileId, run: after.lastSyncRunId, sheet: after.sheet, row: after.rowNumber, warnings: after.warnings })
      .toEqual({ file: other.id, run: run.id, sheet: 'MS Log (2)', row: 42, warnings: ['DATE_ORDER', 'has "quotes", commas and \u{1F6A7}'] });
    expect(after.updatedAt.getTime()).toBeGreaterThanOrEqual(before.updatedAt.getTime());
    const unchanged = (r: typeof before) => ({ ref: r.submittalRef, rev: r.rev, status: r.status, title: r.title, key: r.rowKey, removed: r.removedAt });
    expect(unchanged(after)).toEqual(unchanged(before));
  });

  it('[] sends no statement; an empty warnings list is stored as an empty array', async () => {
    await expect(touchSubmittalRows(db.prisma, [])).resolves.toBeUndefined();
    const row = await read();
    await touchSubmittalRows(db.prisma, [{ id: ID.row, sourceFileId: row.sourceFileId, syncRunId: row.lastSyncRunId ?? ID.run, sheet: row.sheet, rowNumber: 8, warnings: [] }]);
    expect((await read()).warnings).toEqual([]);
  });

  it('works on the runtime login as SYSTEM (row-level security on, as the worker sync)', async () => {
    const worker = createPrismaClient(db.url, { sessionRole: 'SYSTEM' });
    try {
      const row = await read();
      await touchSubmittalRows(worker, [{ id: ID.row, sourceFileId: row.sourceFileId, syncRunId: row.lastSyncRunId ?? ID.run, sheet: 'touched', rowNumber: 9, warnings: ['W'] }]);
    } finally {
      await worker.$disconnect();
    }
    expect(await db.prisma.submittalRow.count({ where: { sheet: 'touched', rowNumber: 9 } })).toBe(1);
  });
});
