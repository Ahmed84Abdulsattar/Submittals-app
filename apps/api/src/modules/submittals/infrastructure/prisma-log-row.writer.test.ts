import { describe, expect, it } from 'vitest';
import type { TransactionRunner } from '../../../database';
import { rowData } from '../domain/rows.fixture';
import { PrismaLogRowWriter, touchedRowOf } from './prisma-log-row.writer';

/** Risk R-PERF5: the unchanged rows of a re-import are touched in one set-based statement, not one UPDATE per row. */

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
