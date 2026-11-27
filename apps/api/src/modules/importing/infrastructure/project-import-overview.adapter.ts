import { Inject, Injectable } from '@nestjs/common';
import type { ProjectFilesOverview, ProjectImportOverviewReader } from '../../projects';
import { ProjectImportOverview, type LogFileOverview } from '../application/project-import-overview';

const fileOf = (f: LogFileOverview): ProjectFilesOverview['files']['SD'] =>
  f.id === null || f.fileName === null || f.status === null || f.uploadedAt === null ? null : { id: f.id, fileName: f.fileName, status: f.status, uploadedAt: f.uploadedAt };

/** `importing` implements the port `projects` needs for the admin Projects table (the dependency is inverted). */
@Injectable()
export class ProjectImportOverviewAdapter implements ProjectImportOverviewReader {
  constructor(@Inject(ProjectImportOverview) private readonly overview: ProjectImportOverview) {}

  async overviewOf(projectIds: readonly string[]): Promise<Map<string, ProjectFilesOverview>> {
    const out = new Map<string, ProjectFilesOverview>();
    for (const [id, s] of await this.overview.overviewOf(projectIds)) {
      out.set(id, { files: { SD: fileOf(s.SD), MS: fileOf(s.MS), AB: fileOf(s.AB) }, rowsToReview: s.rowsToReview, lastImportAt: s.lastImportAt });
    }
    return out;
  }
}
