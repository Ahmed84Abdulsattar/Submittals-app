import { Inject, Injectable } from '@nestjs/common';
import { PROJECT_CONFIG, type ProjectConfigReader } from '../../projects';
import type { ProjectContext, ProjectSettingsReader } from '../application/ports';

/** The project's code and rules settings from `projects` (its public `getProjectConfig`, docs/02 section 3). */
@Injectable()
export class ProjectSettingsAdapter implements ProjectSettingsReader {
  constructor(@Inject(PROJECT_CONFIG) private readonly projects: ProjectConfigReader) {}

  async get(projectId: string): Promise<ProjectContext | null> {
    const config = await this.projects.getProjectConfig(projectId);
    return config === null
      ? null
      : { id: config.id, code: config.code, name: config.name, settings: config.settings };
  }

  async getMany(projectIds: readonly string[]): Promise<ProjectContext[]> {
    const configs = await this.projects.getProjectConfigs(projectIds);
    return configs.map((c) => ({ id: c.id, code: c.code, name: c.name, settings: c.settings }));
  }
}
