import type { MonthAwaitingClose, MonthAwaitingCloseList } from '@innovo/contracts';
import { Inject, Injectable } from '@nestjs/common';
import { CLOCK, type Clock } from '../../../platform/clock';
import { loadProjectInput } from './load-project';
import { MONTH_REPORT_STORE, type MonthReportStore } from './month-report.ports';
import { waitingMonths } from './months';
import {
  PROJECT_DIRECTORY,
  SNAPSHOT_STORE,
  SOURCE_FILE_DIRECTORY,
  SUBMITTAL_READER,
  type ProjectDirectory,
  type ReportProject,
  type SnapshotStore,
  type SourceFileDirectory,
  type SubmittalReader,
} from './ports';

const newestFirst = (a: MonthAwaitingClose, b: MonthAwaitingClose): number =>
  b.month.localeCompare(a.month) || a.project.code.localeCompare(b.project.code);

/**
 * GET /months/awaiting-close (D62: in the app instead of the reminder e-mail). Over the ACTIVE projects with live rows,
 * every ended month that a log type with data has not closed yet. `autoFreezeOn` is set for a month with a draft
 * (ADR-0010 A4); a month without one stays NOT_CLOSED until an admin acts.
 */
@Injectable()
export class ListMonthsAwaitingClose {
  constructor(
    @Inject(PROJECT_DIRECTORY) private readonly projects: ProjectDirectory,
    @Inject(SUBMITTAL_READER) private readonly submittals: SubmittalReader,
    @Inject(SOURCE_FILE_DIRECTORY) private readonly files: SourceFileDirectory,
    @Inject(SNAPSHOT_STORE) private readonly store: SnapshotStore,
    @Inject(CLOCK) private readonly clock: Clock,
    @Inject(MONTH_REPORT_STORE) private readonly reports: MonthReportStore,
  ) {}

  async execute(): Promise<MonthAwaitingCloseList> {
    const drafts = new Map((await this.reports.openDrafts()).map((d) => [`${d.projectId}:${d.month}`, d.autoFreezeOn]));
    const items: MonthAwaitingClose[] = [];
    for (const project of await this.projects.listActive()) items.push(...(await this.ofProject(project, drafts)));
    return { items: items.sort(newestFirst) };
  }

  private async ofProject(project: ReportProject, drafts: ReadonlyMap<string, string>): Promise<MonthAwaitingClose[]> {
    const [input, versions] = await Promise.all([
      loadProjectInput(this.submittals, this.files, project),
      this.store.versions(project.id, {}),
    ]);
    const ref = { id: project.id, code: project.code, name: project.name };
    return [...waitingMonths(input, versions, this.clock.today())].map(([month, logTypes]) => ({
      project: ref,
      month,
      logTypes,
      autoFreezeOn: drafts.get(`${project.id}:${month}`) ?? null,
    }));
  }
}
