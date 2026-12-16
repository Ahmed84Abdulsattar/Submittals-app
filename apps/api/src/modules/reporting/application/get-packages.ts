import { PackageBreakdownSchema, type LogType, type PackageBreakdown } from '@innovo/contracts';
import { computePackageKpis } from '@innovo/domain';
import { Inject, Injectable } from '@nestjs/common';
import { CLOCK, type Clock } from '../../../platform/clock';
import { effectiveRowsOf, fileLastSavedAt } from './kpi-summary';
import { loadProjectInput, requireProject } from './load-project';
import {
  PROJECT_DIRECTORY,
  SOURCE_FILE_DIRECTORY,
  SUBMITTAL_READER,
  type ProjectDirectory,
  type SourceFileDirectory,
  type SubmittalReader,
} from './ports';

/**
 * GET /projects/{id}/packages (ADR-0023): the KPIs of each package (Location 1) of one log, on effective rows. Every
 * figure comes from @innovo/domain, the same rules as GET /projects/{id}/kpis, so the packages add up to the project.
 */
@Injectable()
export class GetProjectPackages {
  constructor(
    @Inject(PROJECT_DIRECTORY) private readonly projects: ProjectDirectory,
    @Inject(SUBMITTAL_READER) private readonly submittals: SubmittalReader,
    @Inject(SOURCE_FILE_DIRECTORY) private readonly files: SourceFileDirectory,
    @Inject(CLOCK) private readonly clock: Clock,
  ) {}

  async execute(projectId: string, logType: LogType): Promise<PackageBreakdown> {
    const project = await requireProject(this.projects, projectId);
    const input = await loadProjectInput(this.submittals, this.files, project, logType);
    const reportDate = this.clock.today();
    return PackageBreakdownSchema.parse({
      ...computePackageKpis(effectiveRowsOf(input), logType, { today: reportDate }),
      projectId,
      logType,
      reportDate,
      fileLastSavedAt: fileLastSavedAt([input], logType),
    });
  }
}
