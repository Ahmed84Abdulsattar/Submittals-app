import type { LogType, SnapshotTrigger } from '@innovo/contracts';
import { endOfMonth, planMonthClose, type IsoMonth, type PlannedClose } from '@innovo/domain';
import { Inject, Injectable } from '@nestjs/common';
import { CLOCK, type Clock } from '../../../platform/clock';
import { EVENT_BUS, type EventBus } from '../../../platform/events';
import { MonthClosed } from './events';
import { freezeSnapshot } from './freeze-snapshot';
import type { ProjectInput } from './kpi-summary';
import { loadProjectInput } from './load-project';
import { MonthReportFreezer } from './month-report-freezer';
import {
  MONTH_REPORT_STORE,
  REPORTING_UNIT_OF_WORK,
  type MonthReportStore,
  type ReportingUnitOfWork,
} from './month-report.ports';
import { closedVersionsOf, logTypesOf, reportLogsOf } from './months';
import {
  SNAPSHOT_STORE,
  SOURCE_FILE_DIRECTORY,
  SUBMITTAL_READER,
  type ReportProject,
  type SnapshotStore,
  type SnapshotWrite,
  type SourceFileDirectory,
  type StoredSnapshot,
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
 * Closes (or re-closes) one project's month: the rules are `planMonthClose` (only ACTIVE projects, only ended months,
 * re-close needs a reason, one new version per log type); the figures are `buildMonthEndSnapshot`. All log types of
 * one project are stored in one transaction, then `MonthClosed` is published for each. Once no log of the month is open
 * any more, the written report is frozen in the same transaction (ADR-0010 A4).
 */
@Injectable()
export class MonthCloser {
  constructor(
    @Inject(SUBMITTAL_READER) private readonly submittals: SubmittalReader,
    @Inject(SOURCE_FILE_DIRECTORY) private readonly files: SourceFileDirectory,
    @Inject(SNAPSHOT_STORE) private readonly store: SnapshotStore,
    @Inject(EVENT_BUS) private readonly events: EventBus,
    @Inject(CLOCK) private readonly clock: Clock,
    @Inject(MonthReportFreezer) private readonly freezer: MonthReportFreezer,
    @Inject(MONTH_REPORT_STORE) private readonly reports: MonthReportStore,
    @Inject(REPORTING_UNIT_OF_WORK) private readonly unitOfWork: ReportingUnitOfWork,
  ) {}

  /** `loaded`: the project as already read, for closing several months in a row. */
  async close(project: ReportProject, command: CloseCommand, loaded?: ProjectInput): Promise<StoredSnapshot[]> {
    const { month } = command;
    const today = this.clock.today();
    const input = loaded ?? (await loadProjectInput(this.submittals, this.files, project));
    const existing = await this.store.versions(project.id, { month });
    const planned = planMonthClose({
      projectStatus: project.status === 'ACTIVE' ? 'ACTIVE' : 'PENDING',
      month,
      today,
      trigger: command.trigger,
      reason: command.reason,
      available: logTypesOf(input),
      closed: closedVersionsOf(existing, month),
      ...(command.logTypes === undefined ? {} : { logTypes: command.logTypes }),
    });
    const closedAt = this.clock.now().toISOString();
    const writes = await this.freezeAll(input, planned, { ...command, today, closedAt });
    const logs = reportLogsOf(input, existing, today, month);
    const stillOpen = logs.filter(
      (log) => log.closedVersion === null && !planned.some((p) => p.logType === log.logType),
    );
    const report = stillOpen.length === 0
      ? await this.freezer.nextVersion({
          input,
          logs,
          month,
          trigger: command.trigger,
          reason: command.reason?.trim() ?? null,
          frozenById: command.closedById,
          frozenAt: closedAt,
        })
      : null;
    await this.unitOfWork.run(async () => {
      await this.store.saveAll(writes);
      if (report !== null) await this.reports.addVersion(project.id, month, report);
    });
    for (const { snapshot } of writes) await this.publish(snapshot, command.trigger === 'RECLOSE');
    return writes.map((w) => w.snapshot);
  }

  private async freezeAll(
    input: ProjectInput,
    planned: readonly PlannedClose[],
    { month, today, trigger, reason, closedById, closedAt }: CloseCommand & { today: string; closedAt: string },
  ): Promise<SnapshotWrite[]> {
    const writes: SnapshotWrite[] = [];
    for (const { logType, version } of planned) {
      const rows = await this.submittals.presentLatestRows(input.project.id, logType, endOfMonth(month));
      const frozen = { trigger, reason: reason?.trim() ?? null, closedById, closedAt };
      writes.push(freezeSnapshot({ input, logType, month, today, version, rows, ...frozen }));
    }
    return writes;
  }

  private publish(snapshot: StoredSnapshot, reclose: boolean): Promise<void> {
    return this.events.publish(MonthClosed, {
      projectId: snapshot.projectId,
      logType: snapshot.logType,
      month: snapshot.month,
      version: snapshot.version,
      closedBy: snapshot.closedById,
      reclose,
    });
  }
}
