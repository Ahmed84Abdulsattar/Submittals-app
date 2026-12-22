import { Inject, Injectable } from '@nestjs/common';
import {
  LOG_TYPES,
  type LogType,
  type Project,
  type ProjectAdminList,
  type UpdateProject as UpdateProjectInput,
} from '@innovo/contracts';
import { ProjectMemberships } from '../../identity';
import { CLOCK, type Clock } from '../../../platform/clock';
import { AUDIT_TRAIL, UNIT_OF_WORK, type AuditTrail, type UnitOfWork } from '../../../platform/persistence';
import { ProjectNotFoundError, assertStatusChange, stripSurroundingQuotes } from '../domain';
import {
  PROJECT_FIGURES,
  IMPORT_OVERVIEW_READER,
  PROJECT_REPOSITORY,
  type ProjectFigures,
  type ProjectHeader,
  type ProjectFilesOverview,
  type ProjectImportOverviewReader,
  type ProjectPatch,
  type ProjectRepository,
} from './ports';
import { PROJECT_IMAGE_REPOSITORY, type ProjectImageRepository } from './project-image-ports';
import { imageOf } from './project-image-presenter';
import { ProjectAssembler } from './project-assembler';

const NO_FILES: ProjectFilesOverview = { files: { SD: null, MS: null, AB: null }, rowsToReview: 0, lastImportAt: null };

/** GET /admin/projects (admin): every project, archived included, with its files and review figures (D34). */
@Injectable()
export class ListAdminProjects {
  constructor(
    @Inject(PROJECT_REPOSITORY) private readonly projects: ProjectRepository,
    @Inject(PROJECT_FIGURES) private readonly figures: ProjectFigures,
    @Inject(IMPORT_OVERVIEW_READER) private readonly imports: ProjectImportOverviewReader,
    @Inject(ProjectMemberships) private readonly memberships: ProjectMemberships,
    @Inject(PROJECT_IMAGE_REPOSITORY) private readonly images: ProjectImageRepository,
  ) {}

  async execute(): Promise<ProjectAdminList> {
    const headers = await this.projects.list({});
    const ids = headers.map((h) => h.id);
    const [counts, overview, memberCounts, images] = await Promise.all([
      this.submittalsPerLog(ids),
      this.imports.overviewOf(ids),
      Promise.all(ids.map(async (id) => [id, (await this.memberships.memberIdsOfProject(id)).length] as const)),
      this.images.findMany(ids),
    ]);
    const members = new Map(memberCounts);
    return {
      items: headers.map((h) => {
        const o = overview.get(h.id) ?? NO_FILES;
        return {
          id: h.id,
          code: h.code,
          name: h.name,
          status: h.status,
          files: o.files,
          submittals: counts(h.id),
          rowsToReview: o.rowsToReview,
          lastImportAt: o.lastImportAt?.toISOString() ?? null,
          memberCount: members.get(h.id) ?? 0,
          image: imageOf(images, h.id),
        };
      }),
    };
  }

  /** Latest rows per log of each project (an admin count, one number per log, D40). */
  private async submittalsPerLog(ids: readonly string[]): Promise<(id: string) => Record<LogType, number>> {
    const perLog = await Promise.all(LOG_TYPES.map(async (lt) => [lt, await this.figures.countsOf(ids, lt)] as const));
    return (id) => {
      const out: Record<LogType, number> = { SD: 0, MS: 0, AB: 0 };
      for (const [lt, counts] of perLog) out[lt] = counts.get(id)?.total ?? 0;
      return out;
    };
  }
}

/** The fields that really change; a name like `"i121"` is stored as `i121`. */
function changesOf(header: ProjectHeader, input: UpdateProjectInput): ProjectPatch {
  const patch: Record<string, unknown> = {};
  const name = input.name === undefined ? undefined : stripSurroundingQuotes(input.name) || header.code;
  if (name !== undefined && name !== header.name) patch['name'] = name;
  for (const key of ['reviewDaysRev0', 'reviewDaysResubmission', 'rejectionTarget', 'excelAgeWarningDays', 'status'] as const) {
    if (input[key] !== undefined && input[key] !== header[key]) patch[key] = input[key];
  }
  return patch as ProjectPatch;
}

/** PATCH /projects/{projectId} (admin): name, review days, rejection target, Excel age, ACTIVE <-> ARCHIVED. Audited. */
@Injectable()
export class UpdateProject {
  constructor(
    @Inject(PROJECT_REPOSITORY) private readonly projects: ProjectRepository,
    @Inject(ProjectAssembler) private readonly assembler: ProjectAssembler,
    @Inject(AUDIT_TRAIL) private readonly audit: AuditTrail,
    @Inject(UNIT_OF_WORK) private readonly unitOfWork: UnitOfWork,
    @Inject(CLOCK) private readonly clock: Clock,
  ) {}

  async execute(projectId: string, input: UpdateProjectInput, actorId: string): Promise<Project> {
    const header = await this.projects.findById(projectId);
    if (header === null) throw new ProjectNotFoundError(projectId);
    if (input.status !== undefined) assertStatusChange(header.status, input.status);
    const patch = changesOf(header, input);
    if (Object.keys(patch).length > 0) {
      await this.unitOfWork.run(async () => {
        await this.projects.update(projectId, patch);
        await this.audit.record({
          actorId,
          action: patch.status === undefined ? 'project.updated' : patch.status === 'ARCHIVED' ? 'project.archived' : 'project.unarchived',
          entityType: 'project',
          entityId: projectId,
          projectId,
          after: { code: header.code, at: this.clock.now().toISOString(), ...patch },
        });
      });
    }
    const updated = await this.projects.findById(projectId);
    if (updated === null) throw new ProjectNotFoundError(projectId);
    return this.assembler.build(updated);
  }
}
