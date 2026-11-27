import { Inject, Injectable } from '@nestjs/common';
import type { RowWarning, RowWarningListQuery, SkippedRow, SkippedRowListQuery, SyncRun, SyncRunListQuery } from '@innovo/contracts';
import type { LogType, RowSource } from '@innovo/domain';
import { reviewKeyOf } from '@innovo/importer';
import { TransactionRunner, type Prisma } from '../../../database';
import type { Page, RunRepository, RunWrite, Window } from '../application/ports';
import { WITH_HOLDS, toJson, toRunView, toSkippedView, toWarningView } from './run-mappers';

const CHUNK = 1000;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** A malformed id can match nothing; asking the database would be an error, not an empty answer. */
const isUuid = (value: string): boolean => UUID.test(value);

const columnsOf = (run: RunWrite) => ({
  fileId: run.fileId,
  projectId: run.projectId,
  logType: run.logType,
  source: run.source,
  trigger: run.trigger,
  dryRun: run.dryRun,
  status: run.status,
  startedAt: run.startedAt,
  finishedAt: run.finishedAt,
  fileETag: run.fileETag,
  fileLastModifiedAt: run.fileLastModifiedAt,
  templateVersion: run.templateVersion,
  counts: toJson(run.counts),
  rejectReason: run.rejectReason === null ? undefined : toJson(run.rejectReason),
  fileWarnings: toJson(run.fileWarnings),
  createdProject: run.createdProject,
  createdBy: run.createdBy,
});

/** `sync_runs` with their holds, row warnings and skipped rows. */
@Injectable()
export class PrismaRunRepository implements RunRepository {
  constructor(@Inject(TransactionRunner) private readonly tx: TransactionRunner) {}

  async save(run: RunWrite): Promise<void> {
    const db = this.tx.current();
    const data = columnsOf(run);
    await db.syncRun.upsert({ where: { id: run.id }, create: { id: run.id, ...data }, update: { ...data, rejectReason: run.rejectReason === null ? undefined : toJson(run.rejectReason) } });
    await Promise.all([
      db.syncHold.deleteMany({ where: { syncRunId: run.id } }),
      db.rowWarning.deleteMany({ where: { syncRunId: run.id } }),
      db.skippedRow.deleteMany({ where: { syncRunId: run.id } }),
    ]);
    await this.children(run);
    if (!run.dryRun && run.review !== undefined) await this.review(run, run.review);
  }

  private async children(run: RunWrite): Promise<void> {
    await this.holds(run);
    await this.warnings(run);
    await this.skipped(run);
  }

  /**
   * D33: the file's review rows are those of its newest real run (the applier carried the decisions over). A row that is
   * still there (same Ref + Rev + values) is updated in place, so its id stays valid for the list on screen.
   */
  private async review(run: RunWrite, rows: NonNullable<RunWrite['review']>): Promise<void> {
    const db = this.tx.current();
    const existing = await db.reviewRow.findMany({ where: { fileId: run.fileId }, select: { id: true, ref: true, rev: true, payloadHash: true }, orderBy: { id: 'asc' } });
    const pool = new Map<string, string[]>();
    for (const e of existing) pool.set(reviewKeyOf(e.ref, e.rev, e.payloadHash), [...(pool.get(reviewKeyOf(e.ref, e.rev, e.payloadHash)) ?? []), e.id]);
    const kept: string[] = [];
    const created: typeof rows[number][] = [];
    for (const r of rows) {
      const id = pool.get(reviewKeyOf(r.ref, r.rev, r.hash))?.shift();
      if (id === undefined) {
        created.push(r);
        continue;
      }
      kept.push(id);
      await db.reviewRow.update({
        where: { id },
        data: { syncRunId: run.id, sheet: r.sheet, rowNumber: r.rowNumber, missing: [...r.missing], payload: toJson(r.data), decision: r.decision, decidedBy: r.decidedBy, decidedAt: r.decidedAt },
      });
    }
    await db.reviewRow.deleteMany({ where: { fileId: run.fileId, id: { notIn: kept } } });
    for (let at = 0; at < created.length; at += CHUNK) {
      await db.reviewRow.createMany({
        data: created.slice(at, at + CHUNK).map((r) => ({
          fileId: run.fileId, syncRunId: run.id, projectId: run.projectId, logType: run.logType, sheet: r.sheet, rowNumber: r.rowNumber,
          ref: r.ref, rev: r.rev, missing: [...r.missing], payload: toJson(r.data), payloadHash: r.hash, decision: r.decision,
          decidedBy: r.decidedBy, decidedAt: r.decidedAt,
        })),
      });
    }
  }

  private async holds(run: RunWrite): Promise<void> {
    if (run.holds.length === 0) return;
    await this.tx.current().syncHold.createMany({
      data: run.holds.map((h) => ({
        syncRunId: run.id,
        code: h.code,
        message: h.message,
        legacyRowsToRetire: h.legacyRowsToRetire,
        decision: run.holdDecision,
      })),
    });
  }

  private async warnings(run: RunWrite): Promise<void> {
    for (let at = 0; at < run.warnings.length; at += CHUNK) {
      await this.tx.current().rowWarning.createMany({
        data: run.warnings.slice(at, at + CHUNK).map((w) => ({
          syncRunId: run.id,
          fileId: run.fileId,
          projectId: run.projectId,
          logType: run.logType,
          rowNumber: w.rowNumber,
          code: w.code,
          field: w.field,
          message: w.message,
          details: w.details === null ? undefined : toJson(w.details),
        })),
      });
    }
  }

  private async skipped(run: RunWrite): Promise<void> {
    for (let at = 0; at < run.skipped.length; at += CHUNK) {
      await this.tx.current().skippedRow.createMany({
        data: run.skipped.slice(at, at + CHUNK).map((s) => ({
          syncRunId: run.id,
          fileId: run.fileId,
          sheet: s.sheet,
          rowNumber: s.rowNumber,
          ref: s.ref,
          reason: s.reason,
          fields: [...s.fields],
        })),
      });
    }
  }

  async discard(runId: string, at: Date): Promise<void> {
    const db = this.tx.current();
    const run = await db.syncRun.update({ where: { id: runId }, data: { status: 'DISCARDED', finishedAt: at } });
    await db.syncHold.updateMany({ where: { syncRunId: runId }, data: { decision: 'REJECTED', decidedAt: at } });
    await db.sourceFile.update({ where: { id: run.fileId }, data: { status: 'REJECTED' } });
  }

  async discardHeld(projectId: string, logType: LogType, source: RowSource, exceptRunId: string, at: Date): Promise<number> {
    const held = await this.tx.current().syncRun.findMany({
      where: { projectId, logType, source, status: 'NEEDS_CONFIRMATION', id: { not: exceptRunId } },
      select: { id: true },
    });
    for (const { id } of held) await this.discard(id, at);
    return held.length;
  }

  async previousApplied(projectId: string, logType: LogType, source: RowSource, before: Date, exceptFileId: string): Promise<SyncRun | null> {
    const row = await this.tx.current().syncRun.findFirst({
      where: { projectId, logType, source, dryRun: false, status: { in: ['SUCCEEDED', 'SUCCEEDED_WITH_WARNINGS'] }, startedAt: { lte: before }, fileId: { not: exceptFileId } },
      include: WITH_HOLDS,
      orderBy: [{ startedAt: 'desc' }, { id: 'asc' }],
    });
    return row === null ? null : toRunView(row);
  }

  async find(projectId: string, runId: string): Promise<SyncRun | null> {
    if (!isUuid(runId)) return null;
    const row = await this.tx.current().syncRun.findFirst({ where: { id: runId, projectId }, include: WITH_HOLDS });
    return row === null ? null : toRunView(row);
  }

  async findAny(runId: string): Promise<SyncRun | null> {
    if (!isUuid(runId)) return null;
    const row = await this.tx.current().syncRun.findUnique({ where: { id: runId }, include: WITH_HOLDS });
    return row === null ? null : toRunView(row);
  }

  async list(projectId: string, query: SyncRunListQuery, window: Window): Promise<Page<SyncRun>> {
    if (query.fileId !== undefined && !isUuid(query.fileId)) return { items: [], total: 0 };
    const where: Prisma.SyncRunWhereInput = {
      projectId,
      ...(query.fileId === undefined ? {} : { fileId: query.fileId }),
      ...(query.status === undefined || query.status.length === 0 ? {} : { status: { in: query.status } }),
    };
    const db = this.tx.current();
    const [rows, total] = await Promise.all([
      db.syncRun.findMany({ where, include: WITH_HOLDS, orderBy: [{ startedAt: 'desc' }, { id: 'asc' }], skip: window.skip, take: window.take }),
      db.syncRun.count({ where }),
    ]);
    return { items: rows.map(toRunView), total };
  }

  /** Without a run id: the newest run of each file (dry runs left out), as the register's warning badge shows. */
  async listWarnings(projectId: string, query: RowWarningListQuery, window: Window): Promise<Page<RowWarning>> {
    if (query.syncRunId !== undefined && !isUuid(query.syncRunId)) return { items: [], total: 0 };
    const db = this.tx.current();
    const runIds = query.syncRunId === undefined ? await this.latestRunIds(projectId) : [query.syncRunId];
    const where: Prisma.RowWarningWhereInput = {
      projectId,
      syncRunId: { in: runIds },
      ...(query.logType === undefined ? {} : { logType: query.logType }),
      ...(query.code === undefined || query.code.length === 0 ? {} : { code: { in: query.code } }),
    };
    const [rows, total] = await Promise.all([
      db.rowWarning.findMany({ where, orderBy: [{ rowNumber: 'asc' }, { id: 'asc' }], skip: window.skip, take: window.take }),
      db.rowWarning.count({ where }),
    ]);
    return { items: rows.map(toWarningView), total };
  }

  private async latestRunIds(projectId: string): Promise<string[]> {
    const rows = await this.tx.current().$queryRaw<{ id: string }[]>`
      SELECT DISTINCT ON (file_id) id::text AS id FROM sync_runs
      WHERE project_id = ${projectId}::uuid AND dry_run = false
      ORDER BY file_id, started_at DESC, id`;
    return rows.map((r) => r.id);
  }

  async listSkipped(runId: string, query: SkippedRowListQuery, window: Window): Promise<Page<SkippedRow>> {
    const where: Prisma.SkippedRowWhereInput = {
      syncRunId: runId,
      ...(query.reason === undefined || query.reason.length === 0 ? {} : { reason: { in: query.reason } }),
    };
    const db = this.tx.current();
    const [rows, total] = await Promise.all([
      db.skippedRow.findMany({ where, orderBy: [{ rowNumber: 'asc' }, { id: 'asc' }], skip: window.skip, take: window.take }),
      db.skippedRow.count({ where }),
    ]);
    return { items: rows.map(toSkippedView), total };
  }
}
