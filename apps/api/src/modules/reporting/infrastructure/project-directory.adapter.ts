import { Inject, Injectable } from '@nestjs/common';
import { PROJECT_CONFIG, type ProjectConfigReader } from '../../projects';
import type { ProjectDirectory, ReportProject } from '../application/ports';

/** Projects and their rule settings, read through the public API of `projects`. */
@Injectable()
export class ProjectDirectoryAdapter implements ProjectDirectory {
  constructor(@Inject(PROJECT_CONFIG) private readonly config: ProjectConfigReader) {}

  find(projectId: string): Promise<ReportProject | null> {
    return this.config.getProjectConfig(projectId);
  }

  async listActive(): Promise<readonly ReportProject[]> {
    return [...(await this.config.listActiveProjects())].sort((a, b) => a.code.localeCompare(b.code));
  }
}
