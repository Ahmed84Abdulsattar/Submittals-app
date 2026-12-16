import { Inject, Injectable } from '@nestjs/common';
import type { ReferenceLists } from '@innovo/contracts';
import type { ProjectSettings, SubcontractorAlias } from '@innovo/domain';
import {
  PROJECT_REPOSITORY,
  REFERENCE_READER,
  type ProjectHeader,
  type ProjectRef,
  type ProjectRepository,
  type ReferenceReader,
} from './ports';

const EMPTY_LISTS: ReferenceLists = {
  disciplines: [], categories: [], materialItems: [], statusCodes: [], locations: { location1: [], location2: [], location3: [] },
};

/** A project and the rules settings (review days, rejection target, code lists) the other modules compute with. */
export interface ProjectConfig {
  readonly id: string;
  readonly code: string;
  readonly name: string;
  readonly status: 'PENDING' | 'ACTIVE' | 'ARCHIVED';
  readonly settings: ProjectSettings;
}

/** Public lookup of `projects` for the modules that apply the rules (submittals, reporting). */
export interface ProjectConfigReader {
  /** Null when the project does not exist. */
  getProjectConfig(projectId: string): Promise<ProjectConfig | null>;
  /** Project Code (cell C4), compared case-insensitively. */
  findProjectByCode(code: string): Promise<ProjectRef | null>;
  /** Every ACTIVE project with its settings (portfolio, close-all, reminders). */
  listActiveProjects(): Promise<ProjectConfig[]>;
  /** The projects of `ids` that exist (any status), sorted by code; one batched read for all of them (P1). */
  getProjectConfigs(ids: readonly string[]): Promise<ProjectConfig[]>;
}
export const PROJECT_CONFIG = Symbol('PROJECT_CONFIG');

@Injectable()
export class ProjectConfigService implements ProjectConfigReader {
  constructor(
    @Inject(PROJECT_REPOSITORY) private readonly projects: ProjectRepository,
    @Inject(REFERENCE_READER) private readonly reference: ReferenceReader,
  ) {}

  async getProjectConfig(projectId: string): Promise<ProjectConfig | null> {
    const header = await this.projects.findById(projectId);
    return header === null ? null : this.buildOne(header);
  }

  async listActiveProjects(): Promise<ProjectConfig[]> {
    return this.buildAll(await this.projects.list({ status: 'ACTIVE' }));
  }

  async getProjectConfigs(ids: readonly string[]): Promise<ProjectConfig[]> {
    return ids.length === 0 ? [] : this.buildAll(await this.projects.list({ ids }));
  }

  /** The reference lists of all the projects in one batched read (P1), not one read per project. */
  private async buildAll(headers: readonly ProjectHeader[]): Promise<ProjectConfig[]> {
    const [lists, aliases] = await Promise.all([
      this.reference.listsOfMany(headers.map((h) => h.id)),
      this.reference.subcontractorAliases(),
    ]);
    return headers.map((h) => this.build(h, lists.get(h.id), aliases));
  }

  private async buildOne(header: ProjectHeader): Promise<ProjectConfig> {
    const [lists, aliases] = await Promise.all([this.reference.listsOf(header.id), this.reference.subcontractorAliases()]);
    return this.build(header, lists, aliases);
  }

  private build(
    header: ProjectHeader,
    lists: ReferenceLists | undefined = EMPTY_LISTS,
    subcontractorAliases: readonly SubcontractorAlias[] = [],
  ): ProjectConfig {
    return {
      id: header.id,
      code: header.code,
      name: header.name,
      status: header.status,
      settings: {
        reviewDaysRev0: header.reviewDaysRev0,
        reviewDaysResubmission: header.reviewDaysResubmission,
        rejectionTarget: header.rejectionTarget,
        statusCodes: lists.statusCodes,
        disciplines: lists.disciplines,
        categories: lists.categories,
        materialItems: lists.materialItems,
        locations: lists.locations,
        subcontractorAliases,
      },
    };
  }

  async findProjectByCode(code: string): Promise<ProjectRef | null> {
    const header = await this.projects.findByCode(code);
    return header === null ? null : toProjectRef(header);
  }
}

export const toProjectRef = (h: ProjectHeader): ProjectRef => ({
  id: h.id,
  code: h.code,
  status: h.status,
  reviewDaysRev0: h.reviewDaysRev0,
  reviewDaysResubmission: h.reviewDaysResubmission,
});
