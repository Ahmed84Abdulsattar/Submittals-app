import { fieldChangesOf, type LogType, type RowSource, type SubmittalRowData } from '@innovo/domain';
import { Inject, Injectable } from '@nestjs/common';
import { CLOCK, type Clock } from '../../../platform/clock';
import { EVENT_BUS, type EventBus } from '../../../platform/events';
import type { FileRecord, RowChange } from '../domain/sync-plan';
import { CorrectionConflictRaised } from './events';
import { ReadModelRefresher } from './read-model-refresher';
import { CorrectionReconciler, type RaisedConflict } from './reconcile-corrections';
import { SUBMITTAL_CHANGE_STORE, type RecordedChange, type SubmittalChangeStore } from './submittal-history';
import { planSyncChanges } from './sync-changes';
import {
  LOG_LOCK,
  LOG_ROW_WRITER,
  UNIT_OF_WORK,
  type LogLock,
  type LogRowWriter,
  type RetiredSet,
  type RowWrite,
  type SyncScope,
  type UnitOfWork,
} from './ports';

/** A stored row as `importing` needs it to plan a sync (the importer's `PreviousRow`). */
export interface LoadedLogRow {
  readonly id: string;
  readonly rowKey: string;
  /** The values as read from Excel (corrections are a separate layer). */
  readonly data: SubmittalRowData;
  /** ISO timestamp when the row was soft-removed by an earlier sync, else null. */
  readonly removedAt: string | null;
}

export interface ApplySyncInput {
  readonly projectId: string;
  readonly logType: LogType;
  readonly source: RowSource;
  readonly sourceFileId: string;
  readonly syncRunId: string;
  /** The COMPLETE set of records of the file: stored rows of the scope that are not in it are soft-removed. */
  readonly records: readonly FileRecord[];
}

export interface ApplySyncResult {
  readonly added: number;
  readonly changed: number;
  readonly unchanged: number;
  readonly removed: number;
  readonly correctionsResolved: number;
  /** Corrections in CONFLICT now for this log type (the Technical Manager's review list). */
  readonly correctionsInConflict: number;
  /** Conflicts newly raised by this sync; pass the result to `announce` after the transaction commits. */
  readonly conflicts: readonly RaisedConflict[];
}

const scopeOf = (input: Pick<ApplySyncInput, 'projectId' | 'logType' | 'source' | 'sourceFileId'>): SyncScope => ({
  projectId: input.projectId,
  logType: input.logType,
  source: input.source,
  sourceFileId: input.source === 'LEGACY' ? input.sourceFileId : undefined,
});

/** ADR-0024: the input columns a file changed in rows that were already stored. New and removed rows are not changes. */
const changesOf = (changed: readonly RowChange[]): RecordedChange[] =>
  changed.flatMap(({ row, record }) =>
    fieldChangesOf(row.data, record.data).map((change) => ({ ...change, submittalId: row.id })),
  );

/** Rows of one scope as the planner needs them (`loadRows`). */
@Injectable()
export class LoadLogRows {
  constructor(@Inject(LOG_ROW_WRITER) private readonly writer: LogRowWriter) {}

  async execute(scope: SyncScope): Promise<LoadedLogRow[]> {
    const rows = await this.writer.loadScope(scope);
    return rows.map((r) => ({ id: r.id, rowKey: r.rowKey, data: r.data, removedAt: r.removedAt }));
  }
}

/**
 * Makes the stored rows of a scope equal to a file (ADR-0007 section 7), idempotently on the upsert key: new rows are
 * inserted, changed rows (and rows that came back) updated, rows missing from the file soft-removed. In the same
 * transaction it reconciles the Technical Manager's corrections of the changed rows (ADR-0012) and rebuilds the computed
 * columns (ADR-0009). Joins the caller's transaction (the sync's); opens its own when called alone. Its first statement
 * takes the sync lock of the project + log (ADR-0012, risk R-DB1 (database testing C1/C2)): already held inside a sync run (re-entrant), and what makes
 * any other caller serialise with the Technical Manager's corrections too.
 */
@Injectable()
export class ApplySync {
  constructor(
    @Inject(CLOCK) private readonly clock: Clock,
    @Inject(UNIT_OF_WORK) private readonly uow: UnitOfWork,
    @Inject(LOG_ROW_WRITER) private readonly writer: LogRowWriter,
    @Inject(CorrectionReconciler) private readonly reconciler: CorrectionReconciler,
    @Inject(ReadModelRefresher) private readonly refresher: ReadModelRefresher,
    @Inject(EVENT_BUS) private readonly bus: EventBus,
    @Inject(LOG_LOCK) private readonly lock: LogLock,
    @Inject(SUBMITTAL_CHANGE_STORE) private readonly changes: SubmittalChangeStore,
  ) {}

  execute(input: ApplySyncInput): Promise<ApplySyncResult> {
    return this.uow.run(() => this.apply(input));
  }

  /** Publishes the conflicts a sync raised. Call it AFTER the sync's transaction committed. */
  async announce(input: { projectId: string; syncRunId: string }, result: ApplySyncResult): Promise<void> {
    for (const c of result.conflicts)
      await this.bus.publish(CorrectionConflictRaised, {
        projectId: input.projectId,
        submittalRowId: c.submittalRowId,
        correctionId: c.correctionId,
        field: c.field,
        syncRunId: input.syncRunId,
      });
  }

  private async apply(input: ApplySyncInput): Promise<ApplySyncResult> {
    const { projectId, logType, sourceFileId, syncRunId } = input;
    await this.lock.acquire(projectId, logType);
    const now = this.clock.now();
    const stored = await this.writer.loadScope(scopeOf(input));
    const plan = planSyncChanges(stored, input.records, sourceFileId);
    const write = (record: FileRecord): RowWrite => ({ record, sourceFileId, syncRunId });
    const withId = (c: { row: { id: string }; record: FileRecord }) => ({ ...write(c.record), rowId: c.row.id });
    await this.writer.insert(projectId, plan.added.map(write));
    await this.writer.update(plan.changed.map(withId));
    await this.changes.record({ projectId, sourceFileId, syncRunId, at: now, changes: changesOf(plan.changed) });
    await this.writer.touch(plan.touched.map(withId));
    await this.writer.softRemove(plan.removed.map((r) => r.id), syncRunId, now);
    const reconciled = await this.reconciler.reconcile(projectId, logType, plan.changed, now);
    await this.refresher.forProject(projectId, logType);
    return {
      added: plan.added.length,
      changed: plan.changed.length,
      unchanged: plan.unchanged + plan.touched.length,
      removed: plan.removed.length,
      correctionsResolved: reconciled.resolved,
      correctionsInConflict: reconciled.inConflict,
      conflicts: reconciled.raised,
    };
  }
}

/** D32: what deleting a file would remove, for the confirm dialog. */
@Injectable()
export class CountFileRows {
  constructor(@Inject(LOG_ROW_WRITER) private readonly writer: LogRowWriter) {}

  execute(fileId: string) {
    return this.writer.countByFile(fileId);
  }
}

/** D32: deleting an uploaded file removes its submittals for good; the surviving revisions of those refs are recomputed. */
@Injectable()
export class PurgeFileRows {
  constructor(
    @Inject(UNIT_OF_WORK) private readonly uow: UnitOfWork,
    @Inject(LOG_ROW_WRITER) private readonly writer: LogRowWriter,
    @Inject(ReadModelRefresher) private readonly refresher: ReadModelRefresher,
  ) {}

  execute(fileId: string): Promise<number> {
    return this.uow.run(async () => {
      const scopes = await this.writer.purgeByFile(fileId);
      for (const s of scopes) await this.refresher.forProject(s.projectId, s.logType);
      return scopes.reduce((sum, s) => sum + s.rows, 0);
    });
  }
}

/** The LEGACY_SWITCH confirmation (ADR-0011): live legacy rows become read-only history, never counted again. */
@Injectable()
export class RetireLegacyRows {
  constructor(
    @Inject(CLOCK) private readonly clock: Clock,
    @Inject(UNIT_OF_WORK) private readonly uow: UnitOfWork,
    @Inject(LOG_ROW_WRITER) private readonly writer: LogRowWriter,
    @Inject(ReadModelRefresher) private readonly refresher: ReadModelRefresher,
  ) {}

  execute(projectId: string, logType: LogType, syncRunId: string): Promise<number> {
    return this.uow.run(async () => {
      const retired = await this.writer.retireLegacy(projectId, logType, syncRunId, this.clock.now());
      await this.refresher.forProject(projectId, logType);
      return retired;
    });
  }
}

/** What undoing the switch of a log would bring back: the old-format rows its newest switch retired (ADR-0011 A4). */
@Injectable()
export class LastRetiredLegacy {
  constructor(@Inject(LOG_ROW_WRITER) private readonly writer: LogRowWriter) {}

  execute(projectId: string, logType: LogType): Promise<RetiredSet | null> {
    return this.writer.lastRetired(projectId, logType);
  }
}

/**
 * The switch to the current template is undone (ADR-0011 A4): exactly the rows that run retired are live again, with their
 * corrections, comments and attachments (they never left the row). Takes the lock of the log, like every sync.
 */
@Injectable()
export class RestoreLegacyRows {
  constructor(
    @Inject(UNIT_OF_WORK) private readonly uow: UnitOfWork,
    @Inject(LOG_ROW_WRITER) private readonly writer: LogRowWriter,
    @Inject(ReadModelRefresher) private readonly refresher: ReadModelRefresher,
    @Inject(LOG_LOCK) private readonly lock: LogLock,
  ) {}

  execute(projectId: string, logType: LogType, syncRunId: string): Promise<number> {
    return this.uow.run(async () => {
      await this.lock.acquire(projectId, logType);
      const restored = await this.writer.restoreRetired(projectId, logType, syncRunId);
      await this.refresher.forProject(projectId, logType);
      return restored;
    });
  }
}
