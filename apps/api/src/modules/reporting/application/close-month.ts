import type { LogType, MonthEndSnapshot, PortfolioCloseQueued } from '@innovo/contracts';
import { MonthNotEndedError, canCloseMonth, type IsoMonth } from '@innovo/domain';
import { Inject, Injectable } from '@nestjs/common';
import { CLOCK, type Clock } from '../../../platform/clock';
import { JOB_QUEUE, type JobQueue } from '../../../platform/jobs';
import { CloseMonthJob, closeMonthJobKey } from './jobs';
import { MonthCloser } from './month-closer';
import { closedVersionsOf } from './months';
import {
  PROJECT_DIRECTORY,
  SNAPSHOT_STORE,
  SOURCE_FILE_DIRECTORY,
  USER_DIRECTORY,
  type ProjectDirectory,
  type ReportProject,
  type SnapshotStore,
  type SourceFileDirectory,
  type UserDirectory,
} from './ports';
import { presentSnapshots } from './snapshot-view';
import { inProjectScope } from './project-scope';

export interface CloseProjectMonthInput {
  readonly projectId: string;
  readonly month: IsoMonth;
  readonly closedById: string;
  /** One log type to close; omitted = every log type the project has (one snapshot each, SD / MS / AB). */
  readonly logType?: LogType | undefined;
}

/** POST /projects/{id}/snapshots/{month}/close (admin): freezes the open log type(s) of an ended month. */
@Injectable()
export class CloseMonth {
  constructor(
    @Inject(USER_DIRECTORY) private readonly users: UserDirectory,
    @Inject(MonthCloser) private readonly closer: MonthCloser,
  ) {}

  async execute(input: CloseProjectMonthInput): Promise<MonthEndSnapshot[]> {
    const closed = await this.closer.close(input.projectId, {
      month: input.month,
      trigger: 'CLOSE',
      reason: null,
      closedById: input.closedById,
      ...(input.logType === undefined ? {} : { logTypes: [input.logType] }),
    });
    return presentSnapshots(this.users, closed);
  }
}

export interface RecloseMonthInput extends CloseProjectMonthInput {
  readonly reason: string;
}

/** POST /projects/{id}/snapshots/{month}/reclose (admin + reason): a new version; every earlier one is kept. */
@Injectable()
export class RecloseMonth {
  constructor(
    @Inject(USER_DIRECTORY) private readonly users: UserDirectory,
    @Inject(MonthCloser) private readonly closer: MonthCloser,
  ) {}

  async execute(input: RecloseMonthInput): Promise<MonthEndSnapshot[]> {
    const closed = await this.closer.close(input.projectId, {
      month: input.month,
      trigger: 'RECLOSE',
      reason: input.reason,
      closedById: input.closedById,
      ...(input.logType === undefined ? {} : { logTypes: [input.logType] }),
    });
    return presentSnapshots(this.users, closed);
  }
}

export interface ClosePortfolioMonthInput {
  readonly month: IsoMonth;
  readonly closedById: string;
  /** Active projects the caller may see; an admin sees them all. */
  readonly visibleProjectIds: readonly string[];
}

/**
 * POST /portfolio/snapshots/{month}/close (admin, M4): one `reporting.close-month` job per visible active project that
 * still has an open log of the month, then 202 at once; the worker closes them one by one (each in its own transaction,
 * as before) and "Months awaiting close" shows them go. Whether the month has ended is still answered here. A log is
 * open when the project has an ACTIVE file of that log type (live rows always come from one, see
 * `PrismaProjectFigures.logTypesOf`) and no snapshot of the month; the job checks again from the rows themselves.
 */
@Injectable()
export class ClosePortfolioMonth {
  constructor(
    @Inject(PROJECT_DIRECTORY) private readonly projects: ProjectDirectory,
    @Inject(SOURCE_FILE_DIRECTORY) private readonly files: SourceFileDirectory,
    @Inject(SNAPSHOT_STORE) private readonly store: SnapshotStore,
    @Inject(JOB_QUEUE) private readonly jobs: JobQueue,
    @Inject(CLOCK) private readonly clock: Clock,
  ) {}

  async execute({ month, closedById, visibleProjectIds }: ClosePortfolioMonthInput): Promise<PortfolioCloseQueued> {
    if (!canCloseMonth(month, this.clock.today())) throw new MonthNotEndedError(month);
    const active = (await this.projects.listActive()).filter(inProjectScope(visibleProjectIds));
    const open = await this.withOpenLogs(active, month);
    for (const { id: projectId } of open) {
      await this.jobs.send(CloseMonthJob, { projectId, month, closedById }, { key: closeMonthJobKey({ projectId, month }) });
    }
    return { month, queued: open.map((p) => ({ projectId: p.id, code: p.code })) };
  }

  /** Two reads for all the projects: their ACTIVE files and the snapshots of the month. */
  private async withOpenLogs(projects: readonly ReportProject[], month: IsoMonth): Promise<ReportProject[]> {
    const ids = projects.map((p) => p.id);
    if (ids.length === 0) return [];
    const [files, versions] = await Promise.all([this.files.activeFilesOf(ids), this.store.versionsOfMonth(ids, month)]);
    return projects.filter((p) => {
      const closed = closedVersionsOf(versions.filter((v) => v.projectId === p.id), month);
      return (files.get(p.id) ?? []).some((f) => closed[f.logType] === undefined);
    });
  }
}
