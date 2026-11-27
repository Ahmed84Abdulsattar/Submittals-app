import { Inject, Injectable } from '@nestjs/common';
import { ModuleRef } from '@nestjs/core';
import {
  PROJECT_IMPORT_OVERVIEW,
  type ProjectFilesOverview,
  type ProjectImportOverviewReader,
} from '../application';

/**
 * Reads the `ProjectImportOverviewReader` that `importing` provides under `PROJECT_IMPORT_OVERVIEW`. Resolved across
 * modules at first use: `importing` imports `projects`, so `projects` cannot import `importing` (no-circular).
 */
@Injectable()
export class ImportOverviewBridge implements ProjectImportOverviewReader {
  private reader: ProjectImportOverviewReader | null = null;

  constructor(@Inject(ModuleRef) private readonly moduleRef: ModuleRef) {}

  overviewOf(projectIds: readonly string[]): Promise<Map<string, ProjectFilesOverview>> {
    this.reader ??= this.moduleRef.get<ProjectImportOverviewReader>(PROJECT_IMPORT_OVERVIEW, { strict: false });
    return this.reader.overviewOf(projectIds);
  }
}
