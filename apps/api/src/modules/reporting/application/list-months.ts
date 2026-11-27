import type { LogType, MonthStatusList } from '@innovo/contracts';
import { Inject, Injectable } from '@nestjs/common';
import { CLOCK, type Clock } from '../../../platform/clock';
import { loadProjectInput, requireProject } from './load-project';
import { monthStatuses } from './months';
import {
  PROJECT_DIRECTORY,
  SNAPSHOT_STORE,
  SOURCE_FILE_DIRECTORY,
  SUBMITTAL_READER,
  type ProjectDirectory,
  type SnapshotStore,
  type SourceFileDirectory,
  type SubmittalReader,
} from './ports';

/** GET /projects/{id}/months?logType= (one log type, D40): LIVE (current month), NOT_CLOSED (ended, waiting for an admin) or CLOSED. */
@Injectable()
export class ListMonths {
  constructor(
    @Inject(PROJECT_DIRECTORY) private readonly projects: ProjectDirectory,
    @Inject(SUBMITTAL_READER) private readonly submittals: SubmittalReader,
    @Inject(SOURCE_FILE_DIRECTORY) private readonly files: SourceFileDirectory,
    @Inject(SNAPSHOT_STORE) private readonly store: SnapshotStore,
    @Inject(CLOCK) private readonly clock: Clock,
  ) {}

  async execute(projectId: string, logType: LogType): Promise<MonthStatusList> {
    const project = await requireProject(this.projects, projectId);
    const [input, versions] = await Promise.all([
      loadProjectInput(this.submittals, this.files, project, logType),
      this.store.versions(projectId, {}),
    ]);
    return { items: monthStatuses(input, versions, this.clock.today(), logType) };
  }
}
