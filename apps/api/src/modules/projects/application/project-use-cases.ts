import { Inject, Injectable } from '@nestjs/common';
import { DEFAULT_REJECTION_TARGET, NEW_PROJECT_REVIEW_DAYS } from '@innovo/domain';
import type {
  CreateProject as CreateProjectInput,
  LogType,
  Project,
  ProjectList,
  ProjectMembers,
  ProjectSummary,
  ReferenceLists,
} from '@innovo/contracts';
import { ProjectMemberships } from '../../identity';
import { CLOCK, type Clock } from '../../../platform/clock';
import {
  ProjectCodeTakenError,
  ProjectNotFoundError,
  UnknownUsersError,
  assertApprovable,
  stripSurroundingQuotes,
  validateProjectCode,
  type ProjectCounts,
} from '../domain';
import {
  PROJECTS_AUDIT_TRAIL,
  PROJECTS_UNIT_OF_WORK,
  PROJECT_FIGURES,
  PROJECT_FILES_READER,
  PROJECT_REPOSITORY,
  REFERENCE_READER,
  type AuditTrail,
  type ProjectFigures,
  type ProjectFilesReader,
  type ProjectHeader,
  type ProjectRepository,
  type ReferenceReader,
  type UnitOfWork,
} from './ports';
import { PROJECT_IMAGE_REPOSITORY, type ProjectImageRepository } from './project-image-ports';
import { imageOf, toProjectImage } from './project-image-presenter';

/** Who is asking: admins see every project, everyone else the active projects they are a member of. */
export interface Viewer {
  readonly id: string;
  readonly role: string;
}

const NO_COUNTS: ProjectCounts = {
  total: 0,
  approved: 0,
  underReview: 0,
  reviseOrRejected: 0,
  overdue: 0,
  approvalRate: null,
};

/** Builds the `Project` contract of one project. */
@Injectable()
export class ProjectAssembler {
  constructor(
    @Inject(PROJECT_FILES_READER) private readonly files: ProjectFilesReader,
    @Inject(REFERENCE_READER) private readonly reference: ReferenceReader,
    @Inject(ProjectMemberships) private readonly memberships: ProjectMemberships,
    @Inject(PROJECT_IMAGE_REPOSITORY) private readonly images: ProjectImageRepository,
  ) {}

  async build(header: ProjectHeader): Promise<Project> {
    const [sourceFiles, statusCodes, memberIds, image] = await Promise.all([
      this.files.sourceFilesOf(header.id),
      this.reference.statusCodesOf(header.id),
      this.memberships.memberIdsOfProject(header.id),
      this.images.find(header.id),
    ]);
    return {
      id: header.id,
      code: header.code,
      name: header.name,
      client: header.client,
      consultant: header.consultant,
      mainContractor: header.mainContractor,
      reviewDaysRev0: header.reviewDaysRev0,
      reviewDaysResubmission: header.reviewDaysResubmission,
      status: header.status,
      sourceFiles,
      lastSyncedAt: header.lastSyncedAt?.toISOString() ?? null,
      memberIds,
      settings: { statusCodes, rejectionTarget: header.rejectionTarget },
      image: image === null ? null : toProjectImage(image),
    };
  }
}

async function requireProject(projects: ProjectRepository, id: string): Promise<ProjectHeader> {
  const header = await projects.findById(id);
  if (header === null) throw new ProjectNotFoundError(id);
  return header;
}

/** GET /projects (every project the caller may see) and GET /portfolio/projects (active ones only). */
@Injectable()
export class ListProjects {
  constructor(
    @Inject(PROJECT_REPOSITORY) private readonly projects: ProjectRepository,
    @Inject(PROJECT_FIGURES) private readonly figures: ProjectFigures,
    @Inject(ProjectMemberships) private readonly memberships: ProjectMemberships,
    @Inject(PROJECT_IMAGE_REPOSITORY) private readonly images: ProjectImageRepository,
  ) {}

  /** Figures of ONE log type (D40, `?logType=`, SD by default) plus the logs each project has (the log switch). */
  async execute(viewer: Viewer, scope: 'visible' | 'portfolio', logType: LogType): Promise<ProjectList> {
    const status = scope === 'portfolio' ? ('ACTIVE' as const) : undefined;
    const headers =
      viewer.role === 'ADMIN'
        ? await this.projects.list({ ...(status === undefined ? {} : { status }) })
        : await this.projects.list({
            ids: await this.memberships.activeProjectIdsOfMember(viewer.id),
            ...(status === undefined ? {} : { status }),
          });
    const ids = headers.map((h) => h.id);
    const [counts, sync, logs, images] = await Promise.all([
      this.figures.countsOf(ids, logType),
      this.figures.syncStatusOf(ids),
      this.figures.logTypesOf(ids),
      this.images.findMany(ids),
    ]);
    const items = headers.map(
      (h): ProjectSummary => ({
        id: h.id,
        code: h.code,
        name: h.name,
        client: h.client,
        status: h.status,
        lastSyncedAt: h.lastSyncedAt?.toISOString() ?? null,
        syncStatus: sync.get(h.id) ?? 'NEVER_SYNCED',
        logType,
        logTypes: logs.get(h.id) ?? [],
        ...(counts.get(h.id) ?? NO_COUNTS),
        image: imageOf(images, h.id),
      }),
    );
    return { items };
  }
}

/** GET /projects/{projectId}. Access (member or admin) was decided by the guard. */
@Injectable()
export class GetProject {
  constructor(
    @Inject(PROJECT_REPOSITORY) private readonly projects: ProjectRepository,
    @Inject(ProjectAssembler) private readonly assembler: ProjectAssembler,
  ) {}

  async execute(projectId: string): Promise<Project> {
    return this.assembler.build(await requireProject(this.projects, projectId));
  }
}

/** GET /projects/{projectId}/reference-lists. */
@Injectable()
export class GetReferenceLists {
  constructor(
    @Inject(PROJECT_REPOSITORY) private readonly projects: ProjectRepository,
    @Inject(REFERENCE_READER) private readonly reference: ReferenceReader,
  ) {}

  async execute(projectId: string): Promise<ReferenceLists> {
    await requireProject(this.projects, projectId);
    return this.reference.listsOf(projectId);
  }
}

abstract class MembersUseCase {
  constructor(
    protected readonly projects: ProjectRepository,
    protected readonly memberships: ProjectMemberships,
    protected readonly assembler: ProjectAssembler,
    protected readonly audit: AuditTrail,
    protected readonly unitOfWork: UnitOfWork,
    protected readonly clock: Clock,
  ) {}

  /** Members must be existing users; an unknown id is a 400 on `userIds`. */
  protected async checkUsers(userIds: readonly string[]): Promise<string[]> {
    const unique = [...new Set(userIds)];
    const unknown = await this.memberships.unknownUserIds(unique);
    if (unknown.length > 0) throw new UnknownUsersError(unknown);
    return unique;
  }
}

/** POST /projects/{projectId}/approve (admin): a PENDING project becomes ACTIVE and gets its members. */
@Injectable()
export class ApproveProject extends MembersUseCase {
  constructor(
    @Inject(PROJECT_REPOSITORY) projects: ProjectRepository,
    @Inject(ProjectMemberships) memberships: ProjectMemberships,
    @Inject(ProjectAssembler) assembler: ProjectAssembler,
    @Inject(PROJECTS_AUDIT_TRAIL) audit: AuditTrail,
    @Inject(PROJECTS_UNIT_OF_WORK) unitOfWork: UnitOfWork,
    @Inject(CLOCK) clock: Clock,
  ) {
    super(projects, memberships, assembler, audit, unitOfWork, clock);
  }

  async execute(projectId: string, input: ProjectMembers, actorId: string): Promise<Project> {
    const header = await requireProject(this.projects, projectId);
    assertApprovable(header);
    const userIds = await this.checkUsers(input.userIds);
    await this.unitOfWork.run(async () => {
      await this.projects.activate(projectId, actorId, this.clock.now());
      await this.memberships.replaceProjectMembers(projectId, userIds, actorId);
      await this.audit.record({
        actorId,
        action: 'project.approved',
        entityType: 'project',
        entityId: projectId,
        projectId,
        after: { code: header.code, memberIds: userIds },
      });
    });
    return this.assembler.build(await requireProject(this.projects, projectId));
  }
}

/** PUT /projects/{projectId}/members (admin): replaces the members; the status does not change. */
@Injectable()
export class ReplaceProjectMembers extends MembersUseCase {
  constructor(
    @Inject(PROJECT_REPOSITORY) projects: ProjectRepository,
    @Inject(ProjectMemberships) memberships: ProjectMemberships,
    @Inject(ProjectAssembler) assembler: ProjectAssembler,
    @Inject(PROJECTS_AUDIT_TRAIL) audit: AuditTrail,
    @Inject(PROJECTS_UNIT_OF_WORK) unitOfWork: UnitOfWork,
    @Inject(CLOCK) clock: Clock,
  ) {
    super(projects, memberships, assembler, audit, unitOfWork, clock);
  }

  async execute(projectId: string, input: ProjectMembers, actorId: string): Promise<Project> {
    await requireProject(this.projects, projectId);
    const userIds = await this.checkUsers(input.userIds);
    await this.unitOfWork.run(async () => {
      await this.memberships.replaceProjectMembers(projectId, userIds, actorId);
      await this.audit.record({
        actorId,
        action: 'project.members_replaced',
        entityType: 'project',
        entityId: projectId,
        projectId,
        after: { memberIds: userIds },
      });
    });
    return this.assembler.build(await requireProject(this.projects, projectId));
  }
}

/**
 * POST /projects (admin): registers an ACTIVE project by hand. The code follows the same rules as cell C4 (trimmed,
 * unique whatever the case, never the placeholder), so a later unified file with that code syncs into this project.
 */
@Injectable()
export class CreateProject {
  constructor(
    @Inject(PROJECT_REPOSITORY) private readonly projects: ProjectRepository,
    @Inject(ProjectAssembler) private readonly assembler: ProjectAssembler,
    @Inject(PROJECTS_AUDIT_TRAIL) private readonly audit: AuditTrail,
    @Inject(PROJECTS_UNIT_OF_WORK) private readonly unitOfWork: UnitOfWork,
    @Inject(CLOCK) private readonly clock: Clock,
  ) {}

  async execute(input: CreateProjectInput, actorId: string): Promise<Project> {
    const code = validateProjectCode(input.code);
    const header = await this.unitOfWork.run(async () => {
      if ((await this.projects.findByCode(code)) !== null) throw new ProjectCodeTakenError(code);
      const created = await this.projects.create(
        {
          code,
          name: stripSurroundingQuotes(input.name) || code,
          reviewDaysRev0: input.reviewDaysRev0 ?? NEW_PROJECT_REVIEW_DAYS,
          reviewDaysResubmission: input.reviewDaysResubmission ?? NEW_PROJECT_REVIEW_DAYS,
          rejectionTarget: input.rejectionTarget ?? DEFAULT_REJECTION_TARGET,
          createdBy: actorId,
        },
        this.clock.now(),
      );
      await this.audit.record({
        actorId,
        action: 'project.created',
        entityType: 'project',
        entityId: created.id,
        projectId: created.id,
        after: { ...input },
      });
      return created;
    });
    return this.assembler.build(header);
  }
}
