import type { LogType, SnapshotTrigger } from '@innovo/contracts';
import { endOfMonth, planMonthClose, type IsoMonth, type PlannedClose } from '@innovo/domain';
import { Inject, Injectable } from '@nestjs/common';
import { CLOCK, type Clock } from '../../../platform/clock';
import { UNIT_OF_WORK, type UnitOfWork, type UnitOfWorkOptions } from '../../../platform/persistence';
import { freezeSnapshot } from './freeze-snapshot';
import type { ProjectInput } from './kpi-summary';
import { loadProjectInput, requireProject } from './load-project';
import { MonthReportFreezer } from './month-report-freezer';
import { MONTH_REPORT_STORE, type MonthReportStore } from './month-report.ports';
import { closedVersionsOf, logTypesOf, reportLogsOf } from './months';
import {
  PROJECT_DIRECTORY,
  SNAPSHOT_STORE,
  SOURCE_FILE_DIRECTORY,
  SUBMITTAL_READER,
  type ProjectDirectory,
  type SnapshotStore,
  type SnapshotWrite,
  type SourceFileDirectory,
  type StoredSnapshot,
  type StoredVersion,
  type SubmittalReader,
} from './ports';

export interface CloseCommand {
  readonly month: IsoMonth;
  readonly trigger: SnapshotTrigger;
  readonly reason: string | null;
  /** Null only for AUTO: the month-end job froze the month. */
  readonly closedById: string | null;
  /** Close or re-close only these log types; default: the open ones (CLOSE, AUTO) or every one with data (RECLOSE). */
  readonly logTypes?: readonly LogType[];
}

/**
 * A close reads, calculates and stores every log of a project in one transaction, every read seeing the database as at
 * the first one whatever others commit meanwhile; a project with many rows needs more than the default 60 s.
 */
export const CLOSE: UnitOfWorkOptions = { consistent: true, timeoutMs: 120_000 };

/** What one project holds for a month, as one read of the database. */
interface MonthState {
  readonly input: ProjectInput;
  readonly existing: readonly StoredVersion[];
}

/**
 * Closes (or re-closes) one project's month: the rules are `planMonthClose` (only ACTIVE projects, only ended months,
 * re-close needs a reason, one new version per log type); the figures are `buildMonthEndSnapshot`. Everything is read and
 * stored in one transaction that sees one state of the database, so the figures and the kept rows always agree, whatever a
 * sync commits meanwhile. Once no log of the month is open any more,
 * the written report is frozen in the same transaction (ADR-0010 A4).
 */
@Injectable()
export class MonthCloser {
  constructor(
    @Inject(PROJECT_DIRECTORY) private readonly projects: ProjectDirectory,
    @Inject(SUBMITTAL_READER) private readonly submittals: SubmittalReader,
    @Inject(SOURCE_FILE_DIRECTORY) private readonly files: SourceFileDirectory,
    @Inject(SNAPSHOT_STORE) private readonly store: SnapshotStore,
    @Inject(CLOCK) private readonly clock: Clock,
    @Inject(MonthReportFreezer) private readonly freezer: MonthReportFreezer,
    @Inject(MONTH_REPORT_STORE) private readonly reports: MonthReportStore,
    @Inject(UNIT_OF_WORK) private readonly unitOfWork: UnitOfWork,
  ) {}

  async close(projectId: string, command: CloseCommand): Promise<StoredSnapshot[]> {
    const writes = await this.unitOfWork.run(async () => this.freeze(await this.read(projectId, command.month), command), CLOSE);
    return writes.map((w) => w.snapshot);
  }

  /** The same for a project that may have no log left to close: then nothing happens. */
  async closeOpen(projectId: string, command: Omit<CloseCommand, 'logTypes'>): Promise<StoredSnapshot[]> {
    const writes = await this.unitOfWork.run(async () => {
      const state = await this.read(projectId, command.month);
      const closed = closedVersionsOf(state.existing, command.month);
      const logTypes = logTypesOf(state.input).filter((logType) => closed[logType] === undefined);
      return logTypes.length === 0 ? [] : this.freeze(state, { ...command, logTypes });
    }, CLOSE);
    return writes.map((w) => w.snapshot);
  }

  /**
   * The project is read here too: a sync changes its review days and lists together with its rows. The rows are read
   * `fresh`, never from the log cache: a request may have cached rows of a sync that committed after this transaction
   * took its snapshot, under the version the snapshot still sees.
   */
  private async read(projectId: string, month: IsoMonth): Promise<MonthState> {
    const project = await requireProject(this.projects, projectId);
    const input = await loadProjectInput(this.submittals, this.files, project, undefined, 'fresh');
    return { input, existing: await this.store.versions(projectId, { month }) };
  }

  private async freeze({ input, existing }: MonthState, command: CloseCommand): Promise<SnapshotWrite[]> {
    const { month, trigger } = command;
    const { project } = input;
    const today = this.clock.today();
    const planned = planMonthClose({
      projectStatus: project.status === 'ACTIVE' ? 'ACTIVE' : 'PENDING',
      month,
      today,
      trigger,
      reason: command.reason,
      available: logTypesOf(input),
      closed: closedVersionsOf(existing, month),
      ...(command.logTypes === undefined ? {} : { logTypes: command.logTypes }),
    });
    const closedAt = this.clock.now().toISOString();
    const writes = await this.freezeAll(input, planned, { ...command, today, closedAt });
    await this.store.saveAll(writes);
    const logs = reportLogsOf(input, existing, today, month);
    const stillOpen = logs.some((log) => log.closedVersion === null && !planned.some((p) => p.logType === log.logType));
    if (!stillOpen) {
      const reason = command.reason?.trim() ?? null;
      const report = await this.freezer.nextVersion({ input, logs, month, trigger, reason, frozenById: command.closedById, frozenAt: closedAt });
      await this.reports.addVersion(project.id, month, report);
    }
    return writes;
  }

  private async freezeAll(
    input: ProjectInput,
    planned: readonly PlannedClose[],
    { month, today, trigger, reason, closedById, closedAt }: CloseCommand & { today: string; closedAt: string },
  ): Promise<SnapshotWrite[]> {
    const writes: SnapshotWrite[] = [];
    for (const { logType, version } of planned) {
      const rows = await this.submittals.presentLatestRows(input.project.id, logType, endOfMonth(month), 'fresh');
      const frozen = { trigger, reason: reason?.trim() ?? null, closedById, closedAt };
      writes.push(freezeSnapshot({ input, logType, month, today, version, rows, ...frozen }));
    }
    return writes;
  }
}
