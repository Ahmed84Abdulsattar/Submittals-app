import { LOG_TYPES } from '@innovo/contracts';
import { MonthNotClosedError, type IsoMonth } from '@innovo/domain';
import { Inject, Injectable } from '@nestjs/common';
import type { ExportFile } from './export-snapshot';
import { requireProject } from './load-project';
import { MonthDocuments } from './month-documents';
import { MonthReportPdf, type MonthReportDocument } from './month-report-pdf';
import { PROJECT_DIRECTORY, type ProjectDirectory } from './ports';

/**
 * GET /projects/{id}/snapshots/{month}/report.pdf: every closed log of the month in one file, each on pages of its own (logs
 * are never added up, D40), with the written report of the month once at the end.
 */
@Injectable()
export class ExportMonthReport {
  constructor(
    @Inject(PROJECT_DIRECTORY) private readonly projects: ProjectDirectory,
    @Inject(MonthDocuments) private readonly documents: MonthDocuments,
    @Inject(MonthReportPdf) private readonly pdf: MonthReportPdf,
  ) {}

  async execute(projectId: string, month: IsoMonth): Promise<ExportFile> {
    const project = await requireProject(this.projects, projectId);
    const closed: MonthReportDocument[] = [];
    for (const logType of LOG_TYPES) {
      const document = await this.documents.find(project, month, logType);
      if (document !== null) closed.push(document);
    }
    const [first, ...others] = closed;
    if (first === undefined) throw new MonthNotClosedError(month, LOG_TYPES[0]);
    return { bytes: this.pdf.render([first, ...others]), contentType: 'application/pdf', fileName: `${project.code}-${month}-all-logs.pdf` };
  }
}
