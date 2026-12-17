import { Inject, Injectable } from '@nestjs/common';
import { countLatest, type LogType } from '@innovo/domain';
import { TransactionRunner } from '../../../database';
import { SubmittalLog, type FileRecord } from '../../submittals';
import type { ApplyRowsInput, ApplyRowsResult, OldFormatCounts, PlanScope, RetiredLegacy, StoredPlanRow, SyncRows } from '../application/ports';

const toFileRecord = (sheet: string) => (r: ApplyRowsInput['records'][number]): FileRecord => ({
  rowKey: r.rowKey,
  data: r.data,
  warnings: r.warnings.map((w) => w.code),
  sheet,
  ...(r.missingFields === undefined ? {} : { missingFields: r.missingFields }),
});

/** The rows side of a sync, through the public API of `submittals` (SubmittalLog). Joins the sync's transaction. */
@Injectable()
export class SubmittalRowsAdapter implements SyncRows {
  constructor(
    @Inject(SubmittalLog) private readonly log: SubmittalLog,
    @Inject(TransactionRunner) private readonly tx: TransactionRunner,
  ) {}

  async loadForPlan(scope: PlanScope): Promise<readonly StoredPlanRow[]> {
    if (scope.source === 'LEGACY' && scope.sourceFileId === null) return [];
    const rows = await this.log.loadRows({
      projectId: scope.projectId,
      logType: scope.logType,
      source: scope.source,
      sourceFileId: scope.source === 'LEGACY' ? (scope.sourceFileId ?? undefined) : undefined,
    });
    return rows.map((r) => ({ rowKey: r.rowKey, data: r.data, removedAt: r.removedAt }));
  }

  async countLiveLegacy(projectId: string, logType: LogType): Promise<OldFormatCounts> {
    const rows = await this.log.loadRows({ projectId, logType, source: 'LEGACY', sourceFileId: undefined });
    const live = rows.filter((r) => r.removedAt === null).map((r) => r.data);
    return { rows: live.length, submittals: countLatest(live) };
  }

  lastRetiredLegacy(projectId: string, logType: LogType): Promise<RetiredLegacy | null> {
    return this.log.lastRetiredLegacy(projectId, logType);
  }

  restoreLegacy(projectId: string, logType: LogType, syncRunId: string): Promise<number> {
    return this.log.restoreLegacyRows(projectId, logType, syncRunId);
  }

  countFile(fileId: string) {
    return this.log.countFileRows(fileId);
  }

  /**
   * D32: a file's submittals go for good, with their corrections (append-only otherwise: the corrections go through the
   * admin-only SECURITY DEFINER purge function, ADR-0019 A1). Runs inside the delete's unit of work.
   */
  async purgeFile(fileId: string): Promise<number> {
    return this.log.purgeFileRows(fileId);
  }

  async apply(input: ApplyRowsInput): Promise<ApplyRowsResult> {
    const { projectId, logType, source, syncRunId } = input;
    // A legacy re-upload replaces an earlier legacy file: that file's rows leave first (soft removal).
    if (source === 'LEGACY' && input.sourceFileId !== null) {
      await this.log.applySync({ projectId, logType, source, sourceFileId: input.sourceFileId, syncRunId, records: [] });
    }
    const retired = input.retireLegacy ? await this.log.retireLegacyRows(projectId, logType, syncRunId) : 0;
    const result = await this.log.applySync({
      projectId,
      logType,
      source,
      sourceFileId: input.fileId,
      syncRunId,
      records: input.records.map(toFileRecord(input.sheet)),
    });
    return {
      retiredLegacyRows: retired,
      correctionsResolved: result.correctionsResolved,
      correctionsInConflict: result.correctionsInConflict,
      conflicts: result.conflicts.map((c) => ({
        field: c.field,
        rowKey: c.rowKey,
        row: c.sourceRow,
        excelOld: c.excelOld,
        excelNew: c.excelNew,
        correctionValue: c.correctionValue,
      })),
      afterCommit: () => this.log.announce({ projectId, syncRunId }, result),
    };
  }
}
