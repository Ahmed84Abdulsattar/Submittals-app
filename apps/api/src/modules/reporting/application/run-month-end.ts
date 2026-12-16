import { DomainError, autoFreezeDateOf, draftMonthOf, isAutoFreezeDue } from '@innovo/domain';
import { Inject, Injectable } from '@nestjs/common';
import { CLOCK, type Clock } from '../../../platform/clock';
import { MonthCloser } from './month-closer';
import { MONTH_REPORT_STORE, type MonthReportStore } from './month-report.ports';
import { ListMonthsAwaitingClose } from './months-awaiting-close';
import { PROJECT_DIRECTORY, type ProjectDirectory } from './ports';

export interface MonthEndRun {
  readonly drafted: number;
  readonly frozen: number;
  /** Project codes whose month could not be frozen; tried again at the next run. */
  readonly failed: readonly { readonly code: string; readonly month: string; readonly error: unknown }[];
}

/**
 * The month-end job (ADR-0010 A4): drafts the month that just ended for every ACTIVE project with data, and freezes the
 * drafts nobody confirmed in time. Safe to run at any time and any number of times: a draft keeps its first date, a
 * closed log is never closed again, and months without a draft (older ones) are never touched.
 */
@Injectable()
export class RunMonthEnd {
  constructor(
    @Inject(ListMonthsAwaitingClose) private readonly awaiting: ListMonthsAwaitingClose,
    @Inject(MONTH_REPORT_STORE) private readonly reports: MonthReportStore,
    @Inject(PROJECT_DIRECTORY) private readonly projects: ProjectDirectory,
    @Inject(MonthCloser) private readonly closer: MonthCloser,
    @Inject(CLOCK) private readonly clock: Clock,
  ) {}

  async execute(): Promise<MonthEndRun> {
    const today = this.clock.today();
    const { items } = await this.awaiting.execute();
    let drafted = 0;
    let frozen = 0;
    const failed: MonthEndRun['failed'][number][] = [];
    for (const { project, month, autoFreezeOn } of items) {
      if (autoFreezeOn === null) {
        if (month !== draftMonthOf(today)) continue;
        if ((await this.reports.versions(project.id, month)).length > 0) continue;
        await this.reports.startDraft(project.id, month, autoFreezeDateOf(today));
        drafted += 1;
      } else if (isAutoFreezeDue(autoFreezeOn, today)) {
        const error = await this.freeze(project.id, month);
        if (error === null) frozen += 1;
        else failed.push({ code: project.code, month, error });
      }
    }
    return { drafted, frozen, failed };
  }

  /** One project's problem never stops the others. Null when frozen (also when an admin was faster). */
  private async freeze(projectId: string, month: string): Promise<unknown> {
    try {
      const project = await this.projects.find(projectId);
      if (project === null) return null;
      await this.closer.close(project, { month, trigger: 'AUTO', reason: null, closedById: null });
      return null;
    } catch (error) {
      if (error instanceof DomainError && error.code === 'MONTH_ALREADY_CLOSED') return null;
      return error;
    }
  }
}
