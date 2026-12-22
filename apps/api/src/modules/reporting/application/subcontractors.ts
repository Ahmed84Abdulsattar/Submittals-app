import {
  LOG_TYPES,
  SubcontractorDirectorySchema,
  SubcontractorLogsSchema,
  SubcontractorProfileSchema,
  type SubcontractorDirectory,
  type SubcontractorLogs,
  type SubcontractorLogsQuery,
  type SubcontractorProfile,
  type SubcontractorQuery,
} from '@innovo/contracts';
import {
  combineSubcontractorLogs,
  subcontractorDirectoryOfDigests,
  subcontractorLogPartOfDigests,
  subcontractorProfileOfDigests,
  type IsoDate,
  type ProjectDigest,
  type SubcontractorLogPart,
} from '@innovo/domain';
import { Inject, Injectable } from '@nestjs/common';
import { CLOCK, type Clock } from '../../../platform/clock';
import { SubcontractorNotFoundError } from '../domain/errors';
import { digestsFor, projectDigestsOf, type DigestInput } from './kpi-digest-source';
import {
  PROJECT_DIRECTORY,
  SOURCE_FILE_DIRECTORY,
  SUBMITTAL_READER,
  type ProjectDirectory,
  type SourceFileDirectory,
  type SubmittalReader,
} from './ports';
import { inProjectScope } from './project-scope';

export interface SubcontractorRequest {
  /** Active projects the caller may see (the edge decides); `query.projectIds` narrows them further. */
  readonly visibleProjectIds: readonly string[];
  readonly query: SubcontractorQuery;
}

export interface SubcontractorLogsRequest {
  readonly visibleProjectIds: readonly string[];
  readonly query: SubcontractorLogsQuery;
}

interface LoadedScope {
  readonly inputs: readonly DigestInput[];
  readonly projects: readonly ProjectDigest[];
  readonly today: IsoDate;
}

/**
 * The visible ACTIVE projects of a request with the KPI digest of their log for the query (ADR-0030): one log type (D40),
 * the dashboard filters, today's report date. Stored digests when no filter is set, else computed one project at a time.
 */
@Injectable()
export class SubcontractorScope {
  constructor(
    @Inject(PROJECT_DIRECTORY) private readonly directory: ProjectDirectory,
    @Inject(SUBMITTAL_READER) private readonly submittals: SubmittalReader,
    @Inject(SOURCE_FILE_DIRECTORY) private readonly files: SourceFileDirectory,
    @Inject(CLOCK) private readonly clock: Clock,
  ) {}

  async load(request: SubcontractorRequest): Promise<LoadedScope> {
    const { projectIds, ...filters } = request.query;
    const wanted = (await this.directory.listActive()).filter(inProjectScope(request.visibleProjectIds, projectIds));
    const today = this.clock.today();
    const inputs = await digestsFor({ submittals: this.submittals, files: this.files, projects: wanted, filters, today });
    return { inputs, projects: projectDigestsOf(inputs), today };
  }
}

/** GET /portfolio/subcontractors (D42): every subcontractor of one log type across the projects in scope. */
@Injectable()
export class GetSubcontractorDirectory {
  constructor(@Inject(SubcontractorScope) private readonly scope: SubcontractorScope) {}

  async execute(request: SubcontractorRequest): Promise<SubcontractorDirectory> {
    const { projects } = await this.scope.load(request);
    return SubcontractorDirectorySchema.parse({ items: subcontractorDirectoryOfDigests(projects) });
  }
}

/**
 * GET /portfolio/subcontractors/{key} (D42): one subcontractor's KPIs per project side by side and their monthly history,
 * one log type. Every figure comes from @innovo/domain; this only adds each project's code and name.
 */
@Injectable()
export class GetSubcontractorProfile {
  constructor(@Inject(SubcontractorScope) private readonly scope: SubcontractorScope) {}

  async execute(key: string, request: SubcontractorRequest): Promise<SubcontractorProfile> {
    const { inputs, projects, today } = await this.scope.load(request);
    const profile = subcontractorProfileOfDigests(projects, key, today);
    if (profile === null) throw new SubcontractorNotFoundError(key);
    const headerOf = new Map(inputs.map((i) => [i.project.id, i.project]));
    return SubcontractorProfileSchema.parse({
      ...profile,
      logType: request.query.logType,
      projects: profile.projects.flatMap((p) => {
        const header = headerOf.get(p.projectId);
        return header === undefined ? [] : [{ ...p, code: header.code, name: header.name }];
      }),
    });
  }
}

/**
 * GET /portfolio/subcontractors/{key}/logs: their Shop Drawings, Materials and As Built side by side, each with its own
 * figures (D40: no total over the logs). The three logs' digests are read at the same time (independent reads).
 */
@Injectable()
export class GetSubcontractorLogs {
  constructor(@Inject(SubcontractorScope) private readonly scope: SubcontractorScope) {}

  async execute(key: string, request: SubcontractorLogsRequest): Promise<SubcontractorLogs> {
    const parts: SubcontractorLogPart[] = await Promise.all(
      LOG_TYPES.map(async (logType) => {
        const { projects } = await this.scope.load({ ...request, query: { ...request.query, logType } });
        return subcontractorLogPartOfDigests(projects, key, logType);
      }),
    );
    const logs = combineSubcontractorLogs(key, parts);
    if (logs === null) throw new SubcontractorNotFoundError(key);
    return SubcontractorLogsSchema.parse(logs);
  }
}
