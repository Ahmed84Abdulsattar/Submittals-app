import type { LogType } from '@innovo/domain';
import { Inject, Injectable } from '@nestjs/common';
import {
  TransactionRunner,
  purgeFileCorrections,
  touchSubmittalRows,
  updateSubmittalRows,
  type ChangedRow,
  type TouchedRow,
} from '../../../database';
import type { LogRowWriter, RetiredSet, RowWrite, SyncScope } from '../application/ports';
import type { StoredRow } from '../domain/row-model';
import { ROW_OMIT, WITH_FILE, toColumns, toStoredRow } from './row-mapper';

const INSERT_CHUNK = 500;

type RowUpdate = RowWrite & { readonly rowId: string };

/** The writes of a sync on `submittal_rows` (ADR-0007 section 7): insert, update, touch, soft removal, legacy retirement. */
@Injectable()
export class PrismaLogRowWriter implements LogRowWriter {
  constructor(@Inject(TransactionRunner) private readonly tx: TransactionRunner) {}

  async loadScope(scope: SyncScope): Promise<StoredRow[]> {
    const rows = await this.tx.current().submittalRow.findMany({
      where: {
        projectId: scope.projectId,
        logType: scope.logType,
        source: scope.source,
        retiredAt: null,
        ...(scope.source === 'LEGACY' && scope.sourceFileId !== undefined
          ? { sourceFileId: scope.sourceFileId }
          : {}),
      },
      include: WITH_FILE,
      omit: ROW_OMIT,
      orderBy: [{ submittalRef: 'asc' }, { rev: 'asc' }, { id: 'asc' }],
    });
    return rows.map(toStoredRow);
  }

  async insert(projectId: string, writes: readonly RowWrite[]): Promise<void> {
    for (let at = 0; at < writes.length; at += INSERT_CHUNK) {
      const chunk = writes.slice(at, at + INSERT_CHUNK);
      await this.tx.current().submittalRow.createMany({
        data: chunk.map((w) => ({
          projectId,
          logType: w.record.data.logType,
          sourceFileId: w.sourceFileId,
          rowKey: w.record.rowKey,
          lastSyncRunId: w.syncRunId,
          ...toColumns(w.record),
        })),
      });
    }
  }

  /** Rows whose values changed: one set-based UPDATE per chunk, not one statement per row inside the log's lock. */
  async update(writes: readonly RowUpdate[]): Promise<void> {
    await updateSubmittalRows(this.tx.current(), writes.map(changedRowOf));
  }

  /** Unchanged rows seen again: one set-based UPDATE per chunk, not one statement per row. */
  async touch(writes: readonly RowUpdate[]): Promise<void> {
    await touchSubmittalRows(this.tx.current(), writes.map(touchedRowOf));
  }

  async softRemove(rowIds: readonly string[], syncRunId: string, at: Date): Promise<void> {
    if (rowIds.length === 0) return;
    await this.tx.current().submittalRow.updateMany({
      where: { id: { in: [...rowIds] }, removedAt: null },
      data: { removedAt: at, removedBySyncRunId: syncRunId },
    });
  }

  async retireLegacy(projectId: string, logType: LogType, syncRunId: string, at: Date): Promise<number> {
    const result = await this.tx.current().submittalRow.updateMany({
      where: { projectId, logType, source: 'LEGACY', retiredAt: null, removedAt: null },
      data: { retiredAt: at, retiredBySyncRunId: syncRunId },
    });
    return result.count;
  }

  async lastRetired(projectId: string, logType: LogType): Promise<RetiredSet | null> {
    const db = this.tx.current();
    const retired = { projectId, logType, source: 'LEGACY', retiredAt: { not: null }, removedAt: null } as const;
    const newest = await db.submittalRow.findFirst({ where: retired, orderBy: { retiredAt: 'desc' }, select: { retiredBySyncRunId: true } });
    const syncRunId = newest?.retiredBySyncRunId ?? null;
    if (syncRunId === null) return null;
    const groups = await db.submittalRow.groupBy({
      by: ['sourceFileId', 'revisionState'],
      where: { ...retired, retiredBySyncRunId: syncRunId },
      _count: { _all: true },
    });
    const total = (of: typeof groups): number => of.reduce((sum, g) => sum + g._count._all, 0);
    return {
      syncRunId,
      rows: total(groups),
      submittals: total(groups.filter((g) => g.revisionState === 'L')),
      sourceFileIds: [...new Set(groups.map((g) => g.sourceFileId))],
    };
  }

  async restoreRetired(projectId: string, logType: LogType, syncRunId: string): Promise<number> {
    const result = await this.tx.current().submittalRow.updateMany({
      where: { projectId, logType, source: 'LEGACY', retiredBySyncRunId: syncRunId },
      data: { retiredAt: null, retiredBySyncRunId: null },
    });
    return result.count;
  }

  async countByFile(fileId: string) {
    const db = this.tx.current();
    const where = { submittal: { sourceFileId: fileId } };
    const [submittals, corrections, comments, attachments] = await Promise.all([
      db.submittalRow.count({ where: { sourceFileId: fileId } }),
      db.correction.count({ where }),
      db.comment.count({ where }),
      db.attachment.count({ where }),
    ]);
    return { submittals, corrections, comments, attachments };
  }

  async purgeByFile(fileId: string): Promise<{ projectId: string; logType: LogType; rows: number }[]> {
    const db = this.tx.current();
    const rows = await db.submittalRow.findMany({ where: { sourceFileId: fileId }, select: { id: true, projectId: true, logType: true } });
    if (rows.length === 0) return [];
    const where = { submittalId: { in: rows.map((r) => r.id) } };
    await purgeFileCorrections(db, fileId);
    await db.comment.deleteMany({ where });
    await db.attachment.deleteMany({ where });
    await db.submittalRow.deleteMany({ where: { sourceFileId: fileId } });
    const scopes = new Map<string, { projectId: string; logType: LogType; rows: number }>();
    for (const r of rows) {
      const scope = scopes.get(`${r.projectId}|${r.logType}`) ?? { projectId: r.projectId, logType: r.logType, rows: 0 };
      scopes.set(`${r.projectId}|${r.logType}`, { ...scope, rows: scope.rows + 1 });
    }
    return [...scopes.values()];
  }
}

/** What a touch writes for a row: the same columns as before (file, run, sheet, row number, warnings). */
export const touchedRowOf = (w: RowUpdate): TouchedRow => ({
  id: w.rowId,
  sourceFileId: w.sourceFileId,
  syncRunId: w.syncRunId,
  sheet: w.record.sheet,
  rowNumber: Math.max(1, w.record.data.sourceRow ?? 1),
  warnings: [...w.record.warnings],
});

/** `rowNumber` -> `row_number`, `location1` -> `location_1`: the SQL name of a column of toColumns. */
export const columnNameOf = (field: string): string => field.replace(/([A-Z]|\d+)/g, '_$1').toLowerCase();

/** A date column as the day it holds (dateColumnOf stores UTC midnight), the rest as they are. */
const jsonValueOf = (value: unknown): unknown => (value instanceof Date ? value.toISOString().slice(0, 10) : value);

/** What an update writes for a changed row: the same columns as an insert (toColumns), the file and the run. */
export function changedRowOf(w: RowUpdate): ChangedRow {
  const columns = Object.entries(toColumns(w.record)).map(([field, value]) => [columnNameOf(field), jsonValueOf(value)]);
  const row = { ...Object.fromEntries(columns), id: w.rowId, source_file_id: w.sourceFileId, last_sync_run_id: w.syncRunId };
  return row as ChangedRow;
}
