import type { LogType, SnapshotExportFormat } from '@innovo/contracts';
import { writeWorkbook } from '@innovo/importer';
import { MonthNotClosedError, type IsoMonth } from '@innovo/domain';
import { Inject, Injectable } from '@nestjs/common';
import { withCurrentDiscipline } from '../domain/snapshot-disciplines';
import { changeSheet, reportSheets } from './export/report-sheets';
import { type SheetData } from './export/register-sheets';
import { snapshotSheets } from './export/snapshot-sheets';
import { requireProject } from './load-project';
import { changeSincePreviousMonth } from './month-change';
import { MonthReportPdf } from './month-report-pdf';
import { BUSINESS_DAY, MONTH_REPORT_STORE, type BusinessDay, type MonthReportStore } from './month-report.ports';
import {
  PROJECT_DIRECTORY,
  SNAPSHOT_STORE,
  USER_DIRECTORY,
  type ProjectDirectory,
  type SnapshotStore,
  type UserDirectory,
} from './ports';
import { presentSnapshots } from './snapshot-view';

export interface ExportSnapshotInput {
  readonly projectId: string;
  readonly month: IsoMonth;
  readonly format: SnapshotExportFormat;
  /** One log type (D40): SD, MS and AB month-end reports are exported separately. */
  readonly logType: LogType;
  readonly version?: number | undefined;
}

export interface ExportFile {
  readonly bytes: Uint8Array;
  readonly contentType: string;
  readonly fileName: string;
}

const XLSX_TYPE = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
/** More rows than any log will ever have: an export always carries the whole frozen register. */
const ALL_ROWS = 1_000_000;

const prefixed = (logType: LogType, sheets: readonly SheetData[]): SheetData[] =>
  sheets.map((s) => ({ ...s, name: `${logType} ${s.name}`.slice(0, 31) }));

/**
 * GET /projects/{id}/snapshots/{month}/export.xlsx | export.pdf: the frozen figures and rows of a closed month, never
 * recomputed, with the change since the closed month before it and the newest written report of
 * the month (A4). Excel cells that would run as formulas are neutralised by the workbook writer.
 */
@Injectable()
export class ExportSnapshot {
  constructor(
    @Inject(PROJECT_DIRECTORY) private readonly projects: ProjectDirectory,
    @Inject(SNAPSHOT_STORE) private readonly store: SnapshotStore,
    @Inject(USER_DIRECTORY) private readonly users: UserDirectory,
    @Inject(MONTH_REPORT_STORE) private readonly reports: MonthReportStore,
    @Inject(MonthReportPdf) private readonly pdf: MonthReportPdf,
    @Inject(BUSINESS_DAY) private readonly day: BusinessDay,
  ) {}

  async execute(input: ExportSnapshotInput): Promise<ExportFile> {
    const project = await requireProject(this.projects, input.projectId);
    const found = await this.store.find({
      projectId: project.id,
      logType: input.logType,
      month: input.month,
      ...(input.version === undefined ? {} : { version: input.version }),
    });
    if (found === null) throw new MonthNotClosedError(input.month, input.logType);
    const { disciplines } = project.settings;
    const [snapshot] = await presentSnapshots(this.users, [found], disciplines);
    if (snapshot === undefined) throw new MonthNotClosedError(input.month, input.logType);
    const change = await changeSincePreviousMonth(this.store, { projectId: project.id, logType: input.logType, month: input.month, tiles: snapshot.kpis.tiles });
    const written = (await this.reports.versions(project.id, input.month))[0] ?? null;
    const closedOn = this.day.of(snapshot.closedAt);
    const base = `${project.code}-${input.month}`;
    if (input.format === 'pdf')
      return { bytes: this.pdf.render({ project, snapshot, closedOn, change, written }), contentType: 'application/pdf', fileName: `${base}.pdf` };
    const rows = await this.store.rows({ projectId: project.id, logType: snapshot.logType, month: input.month, version: snapshot.version }, { skip: 0, take: ALL_ROWS });
    const shown = (rows?.items ?? []).map((row) => withCurrentDiscipline(row, disciplines));
    const [summary, ...details] = snapshotSheets(snapshot, shown, closedOn);
    const ofLog = [...(summary === undefined ? [] : [summary]), ...(change === null ? [] : [changeSheet(input.month, change)]), ...details];
    const sheets = [...prefixed(snapshot.logType, ofLog), ...(written === null ? [] : reportSheets(written))];
    return { bytes: writeWorkbook(sheets), contentType: XLSX_TYPE, fileName: `${base}.xlsx` };
  }
}
