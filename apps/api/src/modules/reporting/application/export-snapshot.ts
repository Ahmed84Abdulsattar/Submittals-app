import type { LogType, SnapshotExportFormat } from '@innovo/contracts';
import { writeWorkbook, type MetaLine, type SheetSpec } from '@innovo/importer';
import { MonthNotClosedError, type IsoMonth } from '@innovo/domain';
import { Inject, Injectable } from '@nestjs/common';
import { CLOCK, type Clock } from '../../../platform/clock';
import { APP_CONFIG, type AppConfig } from '../../../platform/config';
import { ExportAudit } from '../../submittals';
import { withCurrentDiscipline } from '../domain/snapshot-disciplines';
import { monthText } from './export/format';
import { changeSheet, reportSheets } from './export/report-sheets';
import { snapshotMeta, snapshotSheets, snapshotTitle } from './export/snapshot-sheets';
import { requireProject } from './load-project';
import { MonthDocuments } from './month-documents';
import { MonthReportPdf, type MonthReportDocument } from './month-report-pdf';
import { PROJECT_DIRECTORY, SNAPSHOT_STORE, type ProjectDirectory, type ReportProject, type SnapshotStore } from './ports';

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

const prefixed = (logType: LogType, sheets: readonly SheetSpec[]): SheetSpec[] =>
  sheets.map((s) => ({ ...s, name: `${logType} ${s.name}`.slice(0, 31) }));

/** The summary carries every line above it; the other sheets name the project, log and month only. */
const BRIEF = new Set(['Project', 'Log', 'Period']);
const briefOf = (meta: readonly MetaLine[]): MetaLine[] => meta.filter((line) => BRIEF.has(line.label));

/** `title` on every sheet; `first` lines on the first one, `rest` on the others. */
const headed = (sheets: readonly SheetSpec[], title: string, first: readonly MetaLine[], rest: readonly MetaLine[]): SheetSpec[] =>
  sheets.map((sheet, i) => ({ ...sheet, title, meta: i === 0 ? first : rest }));

/**
 * GET /projects/{id}/snapshots/{month}/export.xlsx | export.pdf: the frozen figures and rows of a closed month, never
 * recomputed, with the change since the closed month before it and the newest written report of
 * the month. Excel cells that would run as formulas are neutralised by the workbook writer. Every export is audited.
 */
@Injectable()
export class ExportSnapshot {
  constructor(
    @Inject(PROJECT_DIRECTORY) private readonly projects: ProjectDirectory,
    @Inject(SNAPSHOT_STORE) private readonly store: SnapshotStore,
    @Inject(MonthDocuments) private readonly documents: MonthDocuments,
    @Inject(MonthReportPdf) private readonly pdf: MonthReportPdf,
    @Inject(CLOCK) private readonly clock: Clock,
    @Inject(APP_CONFIG) private readonly config: Pick<AppConfig, 'businessTimeZone'>,
    @Inject(ExportAudit) private readonly exports: ExportAudit,
  ) {}

  async execute(input: ExportSnapshotInput): Promise<ExportFile> {
    const project = await requireProject(this.projects, input.projectId);
    const document = await this.documents.find(project, input.month, input.logType, input.version);
    if (document === null) throw new MonthNotClosedError(input.month, input.logType);
    const base = `${project.code}-${input.month}`;
    const file =
      input.format === 'pdf'
        ? { bytes: this.pdf.render([document]), contentType: 'application/pdf', fileName: `${base}.pdf` }
        : await this.workbook(project, document, input, base);
    const { month: period, format, logType } = input;
    await this.exports.record({ kind: 'month-report', format, projectId: project.id, logType, period, fileName: file.fileName });
    return file;
  }

  private async workbook(project: ReportProject, document: MonthReportDocument, input: ExportSnapshotInput, base: string): Promise<ExportFile> {
    const { snapshot, change, written, closedOn } = document;
    const { disciplines } = project.settings;
    const rows = await this.store.rows({ projectId: project.id, logType: snapshot.logType, month: input.month, version: snapshot.version }, { skip: 0, take: ALL_ROWS });
    const shown = (rows?.items ?? []).map((row) => withCurrentDiscipline(row, disciplines));
    const [summary, ...sheets] = snapshotSheets(snapshot, shown);
    // Owner decision 21 Dec 2026: in every Excel export, a data cell of the subcontractor, progress and row sheets whose
    // text starts with = + - @ (tab, CR) gets a leading apostrophe, so it stays text even in a CSV copy.
    const details = sheets.map((sheet) => ({ ...sheet, quoteFormulaText: true }));
    const ofLog = [...(summary === undefined ? [] : [summary]), ...(change === null ? [] : [changeSheet(input.month, change)]), ...details];
    const now = this.clock.now();
    const meta = snapshotMeta(project, snapshot, closedOn, now);
    const brief = briefOf(meta);
    const logSheets = headed(prefixed(snapshot.logType, ofLog), snapshotTitle(project.code, snapshot), meta, brief);
    const report = headed(written === null ? [] : reportSheets(written), `${project.code} · ${monthText(input.month)} month-end report`, brief, brief);
    return { bytes: await writeWorkbook([...logSheets, ...report], { createdAt: now, timeZone: this.config.businessTimeZone }), contentType: XLSX_TYPE, fileName: `${base}.xlsx` };
  }
}
