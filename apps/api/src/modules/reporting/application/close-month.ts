import type { LogType, MonthEndSnapshot } from '@innovo/contracts';
import { MonthNotEndedError, canCloseMonth, type IsoMonth } from '@innovo/domain';
import { Inject, Injectable } from '@nestjs/common';
import { CLOCK, type Clock } from '../../../platform/clock';
import { MonthCloser } from './month-closer';
import { PROJECT_DIRECTORY, USER_DIRECTORY, type ProjectDirectory, type StoredSnapshot, type UserDirectory } from './ports';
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

/** POST /portfolio/snapshots/{month}/close (admin): closes the month for every active project that still has open logs. */
@Injectable()
export class ClosePortfolioMonth {
  constructor(
    @Inject(PROJECT_DIRECTORY) private readonly projects: ProjectDirectory,
    @Inject(USER_DIRECTORY) private readonly users: UserDirectory,
    @Inject(MonthCloser) private readonly closer: MonthCloser,
    @Inject(CLOCK) private readonly clock: Clock,
  ) {}

  async execute(input: ClosePortfolioMonthInput): Promise<MonthEndSnapshot[]> {
    if (!canCloseMonth(input.month, this.clock.today())) throw new MonthNotEndedError(input.month);
    const active = (await this.projects.listActive()).filter((p) => input.visibleProjectIds.includes(p.id));
    const command = { month: input.month, trigger: 'CLOSE', reason: null, closedById: input.closedById } as const;
    const done: StoredSnapshot[] = [];
    for (const project of active) done.push(...(await this.closer.closeOpen(project.id, command)));
    return presentSnapshots(this.users, done);
  }
}
