import type { KpiSummary, PortfolioFilters } from '@innovo/contracts';
import { Inject, Injectable } from '@nestjs/common';
import { CLOCK, type Clock } from '../../../platform/clock';
import { digestsFor, portfolioKpiSummaryOf } from './kpi-digest-source';
import { buildKpiSummary, type KpiFilters } from './kpi-summary';
import { loadProjectInput, requireProject } from './load-project';
import {
  PROJECT_DIRECTORY,
  SOURCE_FILE_DIRECTORY,
  SUBMITTAL_READER,
  type ProjectDirectory,
  type SourceFileDirectory,
  type SubmittalReader,
} from './ports';

/** GET /projects/{id}/kpis: the KPI summary of one project for today (the server clock). */
@Injectable()
export class GetProjectKpis {
  constructor(
    @Inject(PROJECT_DIRECTORY) private readonly projects: ProjectDirectory,
    @Inject(SUBMITTAL_READER) private readonly submittals: SubmittalReader,
    @Inject(SOURCE_FILE_DIRECTORY) private readonly files: SourceFileDirectory,
    @Inject(CLOCK) private readonly clock: Clock,
  ) {}

  async execute(projectId: string, filters: KpiFilters): Promise<KpiSummary> {
    const project = await requireProject(this.projects, projectId);
    const input = await loadProjectInput(this.submittals, this.files, project, filters.logType);
    return buildKpiSummary({ inputs: [input], filters, reportDate: this.clock.today(), portfolio: false });
  }
}

export interface PortfolioKpiInput {
  /** Active projects the caller may see (the edge decides); `filters.projectIds` narrows them further. */
  readonly visibleProjectIds: readonly string[];
  readonly filters: PortfolioFilters;
}

/**
 * GET /portfolio/kpis: counts summed over the selected ACTIVE projects, rates recomputed from the sums. From the KPI
 * digest of each project's log (ADR-0030): stored when no filter is set, else computed one project at a time.
 */
@Injectable()
export class GetPortfolioKpis {
  constructor(
    @Inject(PROJECT_DIRECTORY) private readonly projects: ProjectDirectory,
    @Inject(SUBMITTAL_READER) private readonly submittals: SubmittalReader,
    @Inject(SOURCE_FILE_DIRECTORY) private readonly files: SourceFileDirectory,
    @Inject(CLOCK) private readonly clock: Clock,
  ) {}

  async execute(input: PortfolioKpiInput): Promise<KpiSummary> {
    const { projectIds, ...filters } = input.filters;
    const wanted = (await this.projects.listActive()).filter(
      (p) =>
        input.visibleProjectIds.includes(p.id) &&
        (projectIds === undefined || projectIds.length === 0 || projectIds.includes(p.id)),
    );
    const today = this.clock.today();
    const inputs = await digestsFor({ submittals: this.submittals, files: this.files, projects: wanted, filters, today });
    return portfolioKpiSummaryOf({ inputs, filters, reportDate: today });
  }
}
