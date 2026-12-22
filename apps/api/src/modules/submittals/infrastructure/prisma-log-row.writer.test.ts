import { describe, expect, it } from 'vitest';
import { CHANGED_ROW_COLUMNS, type TransactionRunner } from '../../../database';
import { rowData } from '../domain/rows.fixture';
import { PrismaLogRowWriter, changedRowOf, columnNameOf, touchedRowOf } from './prisma-log-row.writer';
import { toColumns } from './row-mapper';

/** The rows of a sync are written in set-based statements (one per chunk), not one UPDATE per row inside the log lock. */

const FILE = '33333333-3333-4333-8333-333333333333';
const RUN = '44444444-4444-4444-8444-444444444444';

const write = (rowId: string, sourceRow: number | null, warnings: string[] = []) => ({
  rowId,
  sourceFileId: FILE,
  syncRunId: RUN,
  record: { rowKey: `key-${rowId}`, data: rowData({ sourceRow }), warnings, sheet: 'SD Log' },
});

function writer() {
  const statements: { sql: string; values: unknown[] }[] = [];
  const db = {
    $executeRaw: (query: { sql: string; values: unknown[] }) => (statements.push(query), Promise.resolve(1)),
    submittalRow: { update: () => Promise.reject(new TypeError('no per-row update expected')) },
  };
  return { statements, writer: new PrismaLogRowWriter({ current: () => db } as unknown as TransactionRunner) };
}

describe('PrismaLogRowWriter.touch', () => {
  it('writes every touched row in ONE statement, with the same columns as before', async () => {
    const { statements, writer: w } = writer();
    await w.touch([write('r1', 7, ['DATE_ORDER']), write('r2', 9)]);
    expect(statements).toHaveLength(1);
    const rows = JSON.parse(String(statements[0]?.values[0])) as unknown[];
    expect(rows).toEqual([
      { id: 'r1', source_file_id: FILE, last_sync_run_id: RUN, sheet: 'SD Log', row_number: 7, warnings: ['DATE_ORDER'] },
      { id: 'r2', source_file_id: FILE, last_sync_run_id: RUN, sheet: 'SD Log', row_number: 9, warnings: [] },
    ]);
    expect(statements[0]?.sql).toContain('UPDATE submittal_rows');
  });

  it('nothing to touch: no statement', async () => {
    const { statements, writer: w } = writer();
    await w.touch([]);
    expect(statements).toEqual([]);
  });

  it('touchedRowOf keeps the row number at least 1 (CHECK row_number_positive), as the per-row update did', () => {
    expect(touchedRowOf(write('r1', null)).rowNumber).toBe(1);
    expect(touchedRowOf(write('r1', 0)).rowNumber).toBe(1);
    expect(touchedRowOf(write('r1', 12)).rowNumber).toBe(12);
  });
});

describe('PrismaLogRowWriter.update', () => {
  const changed = (rowId: string) => {
    const base = write(rowId, 5);
    return { ...base, record: { ...base.record, data: rowData({ sourceRow: 5, dateSubmitted: '2026-08-01', location1: 'P01' }) } };
  };

  it('writes the changed rows in one statement per 500 rows, never one update per row', async () => {
    const { statements, writer: w } = writer();
    await w.update(Array.from({ length: 1_001 }, (_, i) => changed(`r${i}`)));
    expect(statements).toHaveLength(3);
    expect(statements[0]?.sql).toContain('UPDATE submittal_rows');
    expect(statements[0]?.sql).toContain('removed_at = NULL');
    expect((JSON.parse(String(statements[2]?.values[0])) as unknown[]).length).toBe(1);
  });

  it('nothing changed: no statement', async () => {
    const { statements, writer: w } = writer();
    await w.update([]);
    expect(statements).toEqual([]);
  });

  it('sends every column of an insert under its SQL name, days as YYYY-MM-DD', () => {
    const row = changedRowOf(changed('r1'));
    expect(row).toMatchObject({ id: 'r1', source_file_id: FILE, last_sync_run_id: RUN, date_submitted: '2026-08-01', location_1: 'P01', row_number: 5 });
    expect(Object.keys(row).filter((k) => k !== 'id').sort()).toEqual(Object.keys(CHANGED_ROW_COLUMNS).sort());
  });

  it('knows a SQL type for every column toColumns writes', () => {
    const fields = Object.keys(toColumns(changed('r1').record)).map(columnNameOf);
    expect(fields.filter((name) => !(name in CHANGED_ROW_COLUMNS))).toEqual([]);
    expect(columnNameOf('dateReceivedFromSubcon')).toBe('date_received_from_subcon');
  });
});
