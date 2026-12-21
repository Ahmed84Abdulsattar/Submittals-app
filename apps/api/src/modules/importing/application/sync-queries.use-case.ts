import { Inject, Injectable } from '@nestjs/common';
import type { SourceFileRef, SyncRun } from '@innovo/contracts';
import { SyncRunNotFoundError } from '../domain/errors';
import { FILE_REPOSITORY, RUN_REPOSITORY, type FileRepository, type RunRepository } from './ports';

/** Reads of the sync status: the source files and one run (project scope is the guard's). */
@Injectable()
export class SyncQueries {
  constructor(
    @Inject(FILE_REPOSITORY) private readonly files: FileRepository,
    @Inject(RUN_REPOSITORY) private readonly runs: RunRepository,
  ) {}

  listFiles(projectId: string): Promise<SourceFileRef[]> {
    return this.files.list(projectId);
  }

  async getRun(projectId: string, runId: string): Promise<SyncRun> {
    const run = await this.runs.find(projectId, runId);
    if (run === null) throw new SyncRunNotFoundError(runId);
    return run;
  }
}
