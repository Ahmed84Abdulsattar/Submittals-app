import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createPrismaClient, touchSubmittalRows, updateSubmittalRows } from '../../src/database';
import { rowData } from '../../src/modules/submittals/domain/rows.fixture';
import { changedRowOf } from '../../src/modules/submittals/infrastructure/prisma-log-row.writer';
import { toColumns } from '../../src/modules/submittals/infrastructure/row-mapper';
import { startTestDatabase, type TestDatabase } from '../db/test-database';
import { withClient } from '../support/pg-client';
import { ID, insertWorld } from './world';

/** Puts a row's updated_at far in the past (owner connection: RLS does not apply, no trigger sets it), so a write that sets it shows. */
const BACKDATED = '2020-01-01T00:00:00.000Z';
const backdateRow = (ownerUrl: string) =>
  withClient(ownerUrl, (c) => c.query(`UPDATE submittal_rows SET updated_at = $2 WHERE id = $1`, [ID.row, BACKDATED]));

/**
 * touchSubmittalRows (risk R-PERF5): the set-based "touch" writes exactly what the per-row update wrote, for every row
 * given, and nothing else; [] changes no row; it also works on the runtime login under row-level security (SYSTEM, as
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
    await backdateRow(db.ownerUrl);
    const before = await read();
    const other = await db.prisma.sourceFile.findFirstOrThrow({ where: { NOT: { id: ID.file } } });
    const run = await db.prisma.syncRun.create({ data: { fileId: other.id, projectId: ID.project, logType: 'MS', trigger: 'UPLOAD', status: 'RUNNING' } });
    await touchSubmittalRows(db.prisma, [{ id: ID.row, sourceFileId: other.id, syncRunId: run.id, sheet: 'MS Log (2)', rowNumber: 42,
      warnings: ['DATE_ORDER', 'has "quotes", commas and \u{1F6A7}'] }]);
    const after = await read();
    expect({ file: after.sourceFileId, run: after.lastSyncRunId, sheet: after.sheet, row: after.rowNumber, warnings: after.warnings })
      .toEqual({ file: other.id, run: run.id, sheet: 'MS Log (2)', row: 42, warnings: ['DATE_ORDER', 'has "quotes", commas and \u{1F6A7}'] });
    expect(after.updatedAt.getTime()).toBeGreaterThan(Date.parse('2026-01-01T00:00:00Z'));
    const unchanged = (r: typeof before) => ({ ref: r.submittalRef, rev: r.rev, status: r.status, title: r.title, key: r.rowKey, removed: r.removedAt });
    expect(unchanged(after)).toEqual(unchanged(before));
  });

  it('[] changes no row; an empty warnings list is stored as an empty array', async () => {
    await backdateRow(db.ownerUrl);
    await expect(touchSubmittalRows(db.prisma, [])).resolves.toBeUndefined();
    expect((await read()).updatedAt.toISOString()).toBe(BACKDATED);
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

/**
 * updateSubmittalRows: the set-based update of changed rows writes exactly what the per-row Prisma update wrote (every
 * input column, the row present again), so a sync's result does not depend on which of the two ran.
 */
describe('updateSubmittalRows', () => {
  let db: TestDatabase;

  beforeAll(async () => {
    db = await startTestDatabase();
    await insertWorld(db.ownerUrl);
  }, 180_000);
  afterAll(async () => {
    await db?.stop();
  });

  const record = {
    rowKey: 'MS|UNIFIED|MS-1|0',
    sheet: 'MS Log (changed)',
    warnings: ['DATE_ORDER', 'with "quotes", commas'],
    missingFields: ['Subcontractor'],
    data: rowData({
      logType: 'MS', submittalRef: 'MS-1', rev: 0, sourceRow: 31, folderLink: 'https://x/y', category: '1.04 Concrete Works',
      materialItem: 'Ready mix concrete', subcontractor: 'Gamma \u{1F6A7}', subconTransmittalNo: 'T-9', workflowRef: 'W-1',
      plannedSubmissionDate: '2026-07-01', dateSubmitted: '2026-08-01', dateReturned: '2026-08-20', consultantCode: 'C',
      overdueDays: 3, source: 'LEGACY', overdueSource: 'CALCULATED', remarks: 'line 1\nline 2', materialDescription: 'C40', manufacturer: 'M',
      dateReceivedFromSubcon: '2026-07-28', consultantResponseRef: 'R-1', sampleRequired: 'Yes', sampleRef: 'S-1',
      sustainabilityReview: 'Done', transmittalToSubcon: 'TS-1', dateSentToSubcon: '2026-08-22', customFields: { Zone: 'B2', Qty: 4 },
      // Valid for the CHECKs: an MS row has no locations; a legacy row's Overdue Days are calculated (both enums change).
    }),
  };
  /** The row without updated_at (each write sets its own time). */
  const read = async () => {
    const { updatedAt, ...row } = await db.prisma.submittalRow.findUniqueOrThrow({ where: { id: ID.row } });
    return { row, updatedAt };
  };

  it('writes every column as the per-row update did, and marks a removed row present again', async () => {
    await db.prisma.submittalRow.update({ where: { id: ID.row }, data: { removedAt: new Date(), removedBySyncRunId: ID.run } });
    await backdateRow(db.ownerUrl);
    const write = { rowId: ID.row, sourceFileId: ID.file, syncRunId: ID.run, record };
    await updateSubmittalRows(db.prisma, [changedRowOf(write)]);
    const setBased = await read();
    await db.prisma.submittalRow.update({
      where: { id: ID.row },
      data: { sourceFileId: ID.file, lastSyncRunId: ID.run, removedAt: null, removedBySyncRunId: null, ...toColumns(record) },
    });
    const perRow = await read();
    expect(setBased.row).toEqual(perRow.row);
    expect(setBased.row).toMatchObject({ removedAt: null, sheet: 'MS Log (changed)', source: 'LEGACY', overdueSource: 'CALCULATED', missingFields: ['Subcontractor'] });
    expect(setBased.updatedAt.getTime()).toBeGreaterThan(Date.parse('2026-01-01T00:00:00Z'));
  });

  it('[] changes no row', async () => {
    await backdateRow(db.ownerUrl);
    await expect(updateSubmittalRows(db.prisma, [])).resolves.toBeUndefined();
    expect((await read()).updatedAt.toISOString()).toBe(BACKDATED);
  });
});
