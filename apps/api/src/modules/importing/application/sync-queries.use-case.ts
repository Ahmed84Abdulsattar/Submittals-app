import { Inject, Injectable } from '@nestjs/common';
import type {
  MappingProfile,
  MappingProfileQuery,
  RowWarning,
  RowWarningListQuery,
  SkippedRow,
  SkippedRowListQuery,
  SourceFileRef,
  SyncRun,
  SyncRunListQuery,
} from '@innovo/contracts';
import { ProjectNotFoundError, SyncRunNotFoundError } from '../domain/errors';
import { mappingProfiles, savedMappingProfile } from './mapping-profiles';
import {
  FILE_REPOSITORY,
  LEGACY_MAPPINGS,
  PROJECTS_DIRECTORY,
  RUN_REPOSITORY,
  type FileRepository,
  type LegacyMappings,
  type Page,
  type ProjectsDirectory,
  type RunRepository,
  type Window,
} from './ports';

/** Reads of the sync status: source files, runs, skipped rows, row warnings, mapping profiles (project scope is the guard's). */
@Injectable()
export class SyncQueries {
  constructor(
    @Inject(FILE_REPOSITORY) private readonly files: FileRepository,
    @Inject(RUN_REPOSITORY) private readonly runs: RunRepository,
    @Inject(PROJECTS_DIRECTORY) private readonly projects: ProjectsDirectory,
    @Inject(LEGACY_MAPPINGS) private readonly mappings: LegacyMappings,
  ) {}

  listFiles(projectId: string): Promise<SourceFileRef[]> {
    return this.files.list(projectId);
  }

  listRuns(projectId: string, query: SyncRunListQuery, window: Window): Promise<Page<SyncRun>> {
    return this.runs.list(projectId, query, window);
  }

  async getRun(projectId: string, runId: string): Promise<SyncRun> {
    const run = await this.runs.find(projectId, runId);
    if (run === null) throw new SyncRunNotFoundError(runId);
    return run;
  }

  async listSkipped(projectId: string, runId: string, query: SkippedRowListQuery, window: Window): Promise<Page<SkippedRow>> {
    await this.getRun(projectId, runId);
    return this.runs.listSkipped(runId, query, window);
  }

  listWarnings(projectId: string, query: RowWarningListQuery, window: Window): Promise<Page<RowWarning>> {
    return this.runs.listWarnings(projectId, query, window);
  }

  /** GET /mapping-profiles: the unified profiles and the legacy ones; a project narrows the legacy ones to its code. */
  async profiles(query: MappingProfileQuery): Promise<MappingProfile[]> {
    if (query.projectId === undefined) return mappingProfiles(query, null);
    const project = await this.projects.findById(query.projectId);
    if (project === null) throw new ProjectNotFoundError(query.projectId);
    const saved = (await this.mappings.listFor(project.code))
      .map((s) => savedMappingProfile(project.code, s))
      .filter((p) => (query.kind === undefined || p.kind === query.kind) && (query.logType === undefined || p.logType === query.logType));
    return [...mappingProfiles(query, project.code), ...saved];
  }
}
