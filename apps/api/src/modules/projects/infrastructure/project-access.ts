import { Inject, Injectable } from '@nestjs/common';
import type { ProjectAccess, ProjectAccessStatus, SessionUser } from '../../../common';
import { TransactionRunner } from '../../../database';
import { ProjectMemberships } from '../../identity';
import { isUuid } from './uuid';

/**
 * The `PROJECT_ACCESS` port of src/common (the global guard's project scoping): an admin reaches any project, others
 * only ACTIVE projects they are members of; PENDING projects are admins only (docs/05 section 10.7).
 */
@Injectable()
export class PrismaProjectAccess implements ProjectAccess {
  constructor(
    @Inject(TransactionRunner) private readonly runner: TransactionRunner,
    @Inject(ProjectMemberships) private readonly memberships: ProjectMemberships,
  ) {}

  async statusOf(projectId: string): Promise<ProjectAccessStatus | null> {
    if (!isUuid(projectId)) return null;
    const row = await this.runner
      .current()
      .project.findUnique({ where: { id: projectId }, select: { status: true } });
    return row?.status ?? null;
  }

  isMember(userId: string, projectId: string): Promise<boolean> {
    return this.memberships.isMember(userId, projectId);
  }

  /** Active projects the user may see: every active project for an admin, else the active ones they belong to. */
  async visibleProjectIds(user: SessionUser): Promise<readonly string[]> {
    if (user.role !== 'ADMIN') return this.memberships.activeProjectIdsOfMember(user.id);
    const rows = await this.runner
      .current()
      .project.findMany({ where: { status: 'ACTIVE' }, select: { id: true }, orderBy: { code: 'asc' } });
    return rows.map((r) => r.id);
  }
}
