import type { MonthAwaitingClose, MonthAwaitingCloseList } from '@innovo/contracts';
import { Inject, Injectable } from '@nestjs/common';
import { CLOCK, type Clock } from '../../../platform/clock';
import { loadProjectInput } from './load-project';
import { logTypesOf, monthStatuses } from './months';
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
 * GET /months/awaiting-close (D62: in the app instead of the reminder e-mail). ADR-0010: months are closed by an admin
 * only, so an ended month stays NOT_CLOSED until someone acts. This lists, over the ACTIVE projects with live rows,
 * every ended month that a log type with data has not closed yet. Nothing is closed automatically.
 */
@Injectable()
export class ListMonthsAwaitingClose {
  constructor(
    @Inject(PROJECT_DIRECTORY) private readonly projects: ProjectDirectory,
    @Inject(SUBMITTAL_READER) private readonly submittals: SubmittalReader,
    @Inject(SOURCE_FILE_DIRECTORY) private readonly files: SourceFileDirectory,
    @Inject(SNAPSHOT_STORE) private readonly store: SnapshotStore,
    @Inject(CLOCK) private readonly clock: Clock,
  ) {}

  async execute(): Promise<MonthAwaitingCloseList> {
    const items: MonthAwaitingClose[] = [];
    for (const project of await this.projects.listActive()) items.push(...(await this.ofProject(project)));
    return { items: items.sort(newestFirst) };
  }

  private async ofProject(project: ReportProject): Promise<MonthAwaitingClose[]> {
    const [input, versions] = await Promise.all([
      loadProjectInput(this.submittals, this.files, project),
      this.store.versions(project.id, {}),
    ]);
    if (!input.data.rows.some((r) => !r.retired)) return [];
    const today = this.clock.today();
    const byMonth = new Map<string, MonthAwaitingClose['logTypes'][number][]>();
    for (const logType of logTypesOf(input)) {
      for (const m of monthStatuses(input, versions, today, logType)) {
        if (m.state === 'NOT_CLOSED') byMonth.set(m.month, [...(byMonth.get(m.month) ?? []), logType]);
      }
    }
    const ref = { id: project.id, code: project.code, name: project.name };
    return [...byMonth].map(([month, logTypes]) => ({ project: ref, month, logTypes }));
  }
}
