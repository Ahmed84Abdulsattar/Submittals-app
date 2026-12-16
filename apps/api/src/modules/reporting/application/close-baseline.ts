import type { BaselineResult } from '@innovo/contracts';
import { baselineMonths, type IsoMonth } from '@innovo/domain';
import { Inject, Injectable } from '@nestjs/common';
import { CLOCK, type Clock } from '../../../platform/clock';
import { loadProjectInput, requireProject } from './load-project';
import { MonthCloser } from './month-closer';
import { waitingMonths } from './months';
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

export interface CloseBaselineInput {
  readonly projectId: string;
  readonly upTo: IsoMonth;
  readonly reason: string;
  readonly closedById: string;
}

/**
 * POST /projects/{id}/months/baseline (admin, ADR-0010 A5): closes the months from before the project used the app, oldest
 * first and only the logs that wait. Each month is its own transaction, as any close: if one fails, the months before it
 * stay closed and asking again goes on from there.
 */
@Injectable()
export class CloseBaseline {
  constructor(
    @Inject(PROJECT_DIRECTORY) private readonly projects: ProjectDirectory,
    @Inject(SUBMITTAL_READER) private readonly submittals: SubmittalReader,
    @Inject(SOURCE_FILE_DIRECTORY) private readonly files: SourceFileDirectory,
    @Inject(SNAPSHOT_STORE) private readonly store: SnapshotStore,
    @Inject(MonthCloser) private readonly closer: MonthCloser,
    @Inject(CLOCK) private readonly clock: Clock,
  ) {}

  async execute({ projectId, upTo, reason, closedById }: CloseBaselineInput): Promise<BaselineResult> {
    const project = await requireProject(this.projects, projectId);
    const [input, versions] = await Promise.all([
      loadProjectInput(this.submittals, this.files, project),
      this.store.versions(projectId, {}),
    ]);
    const today = this.clock.today();
    const waiting = waitingMonths(input, versions, today);
    const months = baselineMonths([...waiting.keys()], upTo, today);
    for (const month of months)
      await this.closer.close(project, { month, trigger: 'BASELINE', reason, closedById, logTypes: waiting.get(month) ?? [] }, input);
    return { months };
  }
}
