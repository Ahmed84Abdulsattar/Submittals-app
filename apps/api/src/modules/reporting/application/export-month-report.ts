import { LOG_TYPES } from '@innovo/contracts';
import { MonthNotClosedError, type IsoMonth } from '@innovo/domain';
import { Inject, Injectable } from '@nestjs/common';
import { ExportAudit } from '../../submittals';
import type { ExportFile } from './export-snapshot';
import { requireProject } from './load-project';
import { MonthDocuments } from './month-documents';
import { MonthReportPdf, type MonthReportDocument } from './month-report-pdf';
import { PROJECT_DIRECTORY, type ProjectDirectory } from './ports';

/**
 * GET /projects/{id}/snapshots/{month}/report.pdf: every closed log of the month in one file, each on pages of its own (logs
 * are never added up, D40), with the written report of the month once at the end. Every export is audited.
 */
@Injectable()
export class ExportMonthReport {
  constructor(
    @Inject(PROJECT_DIRECTORY) private readonly projects: ProjectDirectory,
    @Inject(MonthDocuments) private readonly documents: MonthDocuments,
    @Inject(MonthReportPdf) private readonly pdf: MonthReportPdf,
    @Inject(ExportAudit) private readonly exports: ExportAudit,
  ) {}

  async execute(projectId: string, month: IsoMonth): Promise<ExportFile> {
    const project = await requireProject(this.projects, projectId);
    // The logs' frozen documents are independent reads (outside any transaction): read at the same time, kept in log order.
    const found = await Promise.all(LOG_TYPES.map((logType) => this.documents.find(project, month, logType)));
    const closed = found.filter((document): document is MonthReportDocument => document !== null);
    const [first, ...others] = closed;
    if (first === undefined) throw new MonthNotClosedError(month, LOG_TYPES[0]);
    const fileName = `${project.code}-${month}-all-logs.pdf`;
    await this.exports.record({ kind: 'month-report', format: 'pdf', projectId: project.id, logType: null, period: month, fileName });
    return { bytes: this.pdf.render([first, ...others]), contentType: 'application/pdf', fileName };
  }
}
