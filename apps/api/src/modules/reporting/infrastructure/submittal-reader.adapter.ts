import type { LogType } from '@innovo/contracts';
import { Inject, Injectable } from '@nestjs/common';
import { SubmittalReports } from '../../submittals';
import type { ProjectRows, SubmittalReader } from '../application/ports';

/** The register rows of a project, read through the public API of `submittals` (it owns the rows and corrections). */
@Injectable()
export class SubmittalReaderAdapter implements SubmittalReader {
  constructor(@Inject(SubmittalReports) private readonly reports: SubmittalReports) {}

  loadProjectRows(projectId: string, logType?: LogType): Promise<ProjectRows> {
    return this.reports.loadProjectRows(projectId, logType);
  }

  loadProjectsRows(projectIds: readonly string[], logType?: LogType): Promise<ReadonlyMap<string, ProjectRows>> {
    return this.reports.loadProjectsRows(projectIds, logType);
  }

  presentLatestRows: SubmittalReader['presentLatestRows'] = (projectId, logType, asOf) =>
    this.reports.presentLatestRows(projectId, logType, asOf);
}
