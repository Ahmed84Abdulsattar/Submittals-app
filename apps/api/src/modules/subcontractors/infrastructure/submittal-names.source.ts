import { Inject, Injectable } from '@nestjs/common';
import { SubmittalReports } from '../../submittals';
import type { SubcontractorSource } from '../application/list-subcontractors';

/** The subcontractor column of a project's live rows, through the public API of `submittals`. */
@Injectable()
export class SubmittalNamesSource implements SubcontractorSource {
  constructor(@Inject(SubmittalReports) private readonly reports: SubmittalReports) {}

  async distinctNames(projectId: string): Promise<readonly string[]> {
    const { rows } = await this.reports.loadProjectRows(projectId);
    return rows.flatMap((r) => (r.retired || r.subcontractor === null ? [] : [r.subcontractor]));
  }
}
