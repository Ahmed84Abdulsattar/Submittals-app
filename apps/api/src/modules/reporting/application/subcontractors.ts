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
  computeSubcontractorProfile,
  subcontractorDirectory,
  subcontractorLogPart,
  type IdentifiedProjectRows,
  type KpiOptions,
  type SubcontractorLogPart,
} from '@innovo/domain';
import { Inject, Injectable } from '@nestjs/common';
import { CLOCK, type Clock } from '../../../platform/clock';
import { SubcontractorNotFoundError } from '../domain/errors';
import { effectiveRowsOf, kpiFilterOf, type ProjectInput } from './kpi-summary';
import { loadProjectInputs } from './load-project';
import {
  PROJECT_DIRECTORY,
  SOURCE_FILE_DIRECTORY,
  SUBMITTAL_READER,
  type ProjectDirectory,
  type SourceFileDirectory,
  type SubmittalReader,
} from './ports';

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
  readonly inputs: readonly ProjectInput[];
  readonly projects: readonly IdentifiedProjectRows[];
  readonly options: KpiOptions;
}

/**
 * The visible ACTIVE projects of a request with their effective rows (corrections applied, retired rows left out) and the
 * KPI options of the query: one log type (D40), the dashboard filters, today's report date.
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
    const wanted = (await this.directory.listActive()).filter(
      (p) =>
        request.visibleProjectIds.includes(p.id) &&
        (projectIds === undefined || projectIds.length === 0 || projectIds.includes(p.id)),
    );
    const inputs = await loadProjectInputs(this.submittals, this.files, wanted, filters.logType);
    return {
      inputs,
      projects: inputs.map((i) => ({ ...effectiveRowsOf(i), projectId: i.project.id })),
      options: { today: this.clock.today(), filter: kpiFilterOf(filters) },
    };
  }
}

/** GET /portfolio/subcontractors (D42): every subcontractor of one log type across the projects in scope. */
@Injectable()
export class GetSubcontractorDirectory {
  constructor(@Inject(SubcontractorScope) private readonly scope: SubcontractorScope) {}

  async execute(request: SubcontractorRequest): Promise<SubcontractorDirectory> {
    const { projects, options } = await this.scope.load(request);
    return SubcontractorDirectorySchema.parse({ items: subcontractorDirectory(projects, options) });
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
    const { inputs, projects, options } = await this.scope.load(request);
    const profile = computeSubcontractorProfile(projects, key, options);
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
 * figures (D40: no total over the logs). One log's rows are read at a time, so a request never holds the three in memory.
 */
@Injectable()
export class GetSubcontractorLogs {
  constructor(@Inject(SubcontractorScope) private readonly scope: SubcontractorScope) {}

  async execute(key: string, request: SubcontractorLogsRequest): Promise<SubcontractorLogs> {
    const parts: SubcontractorLogPart[] = [];
    for (const logType of LOG_TYPES) {
      const { projects, options } = await this.scope.load({ ...request, query: { ...request.query, logType } });
      parts.push(subcontractorLogPart(projects, key, logType, options));
    }
    const logs = combineSubcontractorLogs(key, parts);
    if (logs === null) throw new SubcontractorNotFoundError(key);
    return SubcontractorLogsSchema.parse(logs);
  }
}
