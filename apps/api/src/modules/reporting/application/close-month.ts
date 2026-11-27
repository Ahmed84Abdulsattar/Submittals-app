import type { LogType, MonthEndSnapshot } from '@innovo/contracts';
import { MonthNotEndedError, canCloseMonth, type IsoMonth } from '@innovo/domain';
import { Inject, Injectable } from '@nestjs/common';
import { CLOCK, type Clock } from '../../../platform/clock';
import { loadProjectInput, requireProject } from './load-project';
import { MonthCloser } from './month-closer';
import { closedVersionsOf, logTypesOf } from './months';
import {
  PROJECT_DIRECTORY,
  SNAPSHOT_STORE,
  SOURCE_FILE_DIRECTORY,
  SUBMITTAL_READER,
  USER_DIRECTORY,
  type ProjectDirectory,
  type SnapshotStore,
  type SourceFileDirectory,
  type StoredSnapshot,
  type SubmittalReader,
  type UserDirectory,
} from './ports';
import { presentSnapshots } from './snapshot-view';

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
    @Inject(PROJECT_DIRECTORY) private readonly projects: ProjectDirectory,
    @Inject(USER_DIRECTORY) private readonly users: UserDirectory,
    @Inject(MonthCloser) private readonly closer: MonthCloser,
  ) {}

  async execute(input: CloseProjectMonthInput): Promise<MonthEndSnapshot[]> {
    const project = await requireProject(this.projects, input.projectId);
    const closed = await this.closer.close(project, {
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
    @Inject(PROJECT_DIRECTORY) private readonly projects: ProjectDirectory,
    @Inject(USER_DIRECTORY) private readonly users: UserDirectory,
    @Inject(MonthCloser) private readonly closer: MonthCloser,
  ) {}

  async execute(input: RecloseMonthInput): Promise<MonthEndSnapshot[]> {
    const project = await requireProject(this.projects, input.projectId);
    const closed = await this.closer.close(project, {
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

/** POST /portfolio/snapshots/{month}/close (admin): closes the month for every active project that still has open logs. */
@Injectable()
export class ClosePortfolioMonth {
  constructor(
    @Inject(PROJECT_DIRECTORY) private readonly projects: ProjectDirectory,
    @Inject(SUBMITTAL_READER) private readonly submittals: SubmittalReader,
    @Inject(SOURCE_FILE_DIRECTORY) private readonly files: SourceFileDirectory,
    @Inject(SNAPSHOT_STORE) private readonly store: SnapshotStore,
    @Inject(USER_DIRECTORY) private readonly users: UserDirectory,
    @Inject(MonthCloser) private readonly closer: MonthCloser,
    @Inject(CLOCK) private readonly clock: Clock,
  ) {}

  async execute(input: ClosePortfolioMonthInput): Promise<MonthEndSnapshot[]> {
    if (!canCloseMonth(input.month, this.clock.today())) throw new MonthNotEndedError(input.month);
    const active = (await this.projects.listActive()).filter((p) => input.visibleProjectIds.includes(p.id));
    const done: StoredSnapshot[] = [];
    for (const project of active) {
      const open = await this.openLogTypes(project.id, input.month, project);
      if (open.length === 0) continue;
      done.push(
        ...(await this.closer.close(project, {
          month: input.month,
          trigger: 'CLOSE',
          reason: null,
          closedById: input.closedById,
          logTypes: open,
        })),
      );
    }
    return presentSnapshots(this.users, done);
  }

  /** Log types with data that have no frozen version of the month yet. */
  private async openLogTypes(projectId: string, month: IsoMonth, project: Parameters<typeof loadProjectInput>[2]) {
    const [pinput, versions] = await Promise.all([
      loadProjectInput(this.submittals, this.files, project),
      this.store.versions(projectId, { month }),
    ]);
    const closed = closedVersionsOf(versions, month);
    return logTypesOf(pinput).filter((lt) => closed[lt] === undefined);
  }
}
