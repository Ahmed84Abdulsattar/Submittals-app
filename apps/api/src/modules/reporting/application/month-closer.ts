import type { LogType } from '@innovo/contracts';
import { endOfMonth, planMonthClose, type IsoMonth } from '@innovo/domain';
import { Inject, Injectable } from '@nestjs/common';
import { CLOCK, type Clock } from '../../../platform/clock';
import { EVENT_BUS, type EventBus } from '../../../platform/events';
import { MonthClosed } from './events';
import { freezeSnapshot } from './freeze-snapshot';
import { loadProjectInput } from './load-project';
import { closedVersionsOf, logTypesOf } from './months';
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
  readonly trigger: 'CLOSE' | 'RECLOSE';
  readonly reason: string | null;
  readonly closedById: string;
  /** Close or re-close only these log types; default: the open ones (CLOSE) or every one with data (RECLOSE). */
  readonly logTypes?: readonly LogType[];
}

/**
 * Closes (or re-closes) one project's month: the rules are `planMonthClose` (only ACTIVE projects, only ended months,
 * re-close needs a reason, one new version per log type); the figures are `buildMonthEndSnapshot`. All log types of
 * one project are stored in one transaction, then `MonthClosed` is published for each.
 */
@Injectable()
export class MonthCloser {
  constructor(
    @Inject(SUBMITTAL_READER) private readonly submittals: SubmittalReader,
    @Inject(SOURCE_FILE_DIRECTORY) private readonly files: SourceFileDirectory,
    @Inject(SNAPSHOT_STORE) private readonly store: SnapshotStore,
    @Inject(EVENT_BUS) private readonly events: EventBus,
    @Inject(CLOCK) private readonly clock: Clock,
  ) {}

  async close(project: ReportProject, command: CloseCommand): Promise<StoredSnapshot[]> {
    const { month } = command;
    const today = this.clock.today();
    const input = await loadProjectInput(this.submittals, this.files, project);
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
    const writes: SnapshotWrite[] = [];
    for (const { logType, version } of planned) {
      const rows = await this.submittals.presentLatestRows(project.id, logType, endOfMonth(month));
      writes.push(
        freezeSnapshot({
          input,
          logType,
          month,
          today,
          version,
          trigger: command.trigger,
          reason: command.reason?.trim() ?? null,
          closedById: command.closedById,
          closedAt,
          rows,
        }),
      );
    }
    await this.store.saveAll(writes);
    for (const { snapshot } of writes) await this.publish(snapshot, command.trigger === 'RECLOSE');
    return writes.map((w) => w.snapshot);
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
