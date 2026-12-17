import type { LogType } from '@innovo/contracts';
import type { IsoMonth, ProjectSettings } from '@innovo/domain';
import { Inject, Injectable } from '@nestjs/common';
import { changeSincePreviousMonth } from './month-change';
import type { MonthReportDocument } from './month-report-pdf';
import { BUSINESS_DAY, MONTH_REPORT_STORE, type BusinessDay, type MonthReportStore } from './month-report.ports';
import { SNAPSHOT_STORE, USER_DIRECTORY, type SnapshotStore, type UserDirectory } from './ports';
import { presentSnapshots } from './snapshot-view';

interface ClosedProject {
  readonly id: string;
  readonly code: string;
  readonly name: string;
  readonly settings: ProjectSettings;
}

/** One log of a closed month as its export shows it: frozen figures, the change since the month before, the written part. */
@Injectable()
export class MonthDocuments {
  constructor(
    @Inject(SNAPSHOT_STORE) private readonly store: SnapshotStore,
    @Inject(USER_DIRECTORY) private readonly users: UserDirectory,
    @Inject(MONTH_REPORT_STORE) private readonly reports: MonthReportStore,
    @Inject(BUSINESS_DAY) private readonly day: BusinessDay,
  ) {}

  /** Null when the log was not closed for the month. The newest version unless one is named. */
  async find(project: ClosedProject, month: IsoMonth, logType: LogType, version?: number): Promise<MonthReportDocument | null> {
    const found = await this.store.find({ projectId: project.id, logType, month, ...(version === undefined ? {} : { version }) });
    if (found === null) return null;
    const [snapshot] = await presentSnapshots(this.users, [found], project.settings.disciplines);
    if (snapshot === undefined) return null;
    const change = await changeSincePreviousMonth(this.store, { projectId: project.id, logType, month, tiles: snapshot.kpis.tiles });
    const written = (await this.reports.versions(project.id, month))[0] ?? null;
    return { project, snapshot, closedOn: this.day.of(snapshot.closedAt), change, written };
  }
}
