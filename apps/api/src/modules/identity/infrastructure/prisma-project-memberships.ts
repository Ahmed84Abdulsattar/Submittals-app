import { Inject, Injectable } from '@nestjs/common';
import { TransactionRunner, type DbClient } from '../../../database';
import { ProjectMemberships } from '../application';
import { isUuid, onlyUuids } from './uuid';

/**
 * `project_members` in PostgreSQL. Existence checks read `users.id` and `projects.id` only (identity never reads any
 * other project data). Replacements run inside the ambient transaction when there is one.
 */
@Injectable()
export class PrismaProjectMemberships extends ProjectMemberships {
  constructor(@Inject(TransactionRunner) private readonly runner: TransactionRunner) {
    super();
  }

  private get db(): DbClient {
    return this.runner.current();
  }

  async unknownUserIds(userIds: readonly string[]): Promise<string[]> {
    const rows = await this.db.user.findMany({
      where: { id: { in: onlyUuids(userIds) } },
      select: { id: true },
    });
    const known = new Set(rows.map((r) => r.id));
    return userIds.filter((id) => !known.has(id));
  }

  async unknownProjectIds(projectIds: readonly string[]): Promise<string[]> {
    const rows = await this.db.project.findMany({
      where: { id: { in: onlyUuids(projectIds) } },
      select: { id: true },
    });
    const known = new Set(rows.map((r) => r.id));
    return projectIds.filter((id) => !known.has(id));
  }

  async allProjectIds(): Promise<string[]> {
    const rows = await this.db.project.findMany({ select: { id: true }, orderBy: { code: 'asc' } });
    return rows.map((r) => r.id);
  }

  async projectIdsOfMember(userId: string): Promise<string[]> {
    if (!isUuid(userId)) return [];
    const rows = await this.db.projectMember.findMany({
      where: { userId },
      select: { projectId: true },
    });
    return rows.map((r) => r.projectId);
  }

  async activeProjectIdsOfMember(userId: string): Promise<string[]> {
    if (!isUuid(userId)) return [];
    const rows = await this.db.projectMember.findMany({
      where: { userId, project: { status: 'ACTIVE' } },
      select: { projectId: true, project: { select: { code: true } } },
      orderBy: { project: { code: 'asc' } },
    });
    return rows.map((r) => r.projectId);
  }

  async memberIdsOfProject(projectId: string): Promise<string[]> {
    if (!isUuid(projectId)) return [];
    const rows = await this.db.projectMember.findMany({
      where: { projectId },
      select: { userId: true },
      orderBy: { createdAt: 'asc' },
    });
    return rows.map((r) => r.userId);
  }

  async isMember(userId: string, projectId: string): Promise<boolean> {
    if (!isUuid(userId) || !isUuid(projectId)) return false;
    return (await this.db.projectMember.count({ where: { userId, projectId } })) > 0;
  }

  async replaceUserProjects(
    userId: string,
    projectIds: readonly string[],
    actorId: string | null,
  ): Promise<void> {
    const wanted = [...new Set(projectIds)];
    await this.db.projectMember.deleteMany({ where: { userId, projectId: { notIn: wanted } } });
    await this.db.projectMember.createMany({
      data: wanted.map((projectId) => ({ userId, projectId, createdBy: actorId })),
      skipDuplicates: true,
    });
  }

  async replaceProjectMembers(
    projectId: string,
    userIds: readonly string[],
    actorId: string | null,
  ): Promise<void> {
    const wanted = [...new Set(userIds)];
    await this.db.projectMember.deleteMany({ where: { projectId, userId: { notIn: wanted } } });
    await this.db.projectMember.createMany({
      data: wanted.map((userId) => ({ projectId, userId, createdBy: actorId })),
      skipDuplicates: true,
    });
  }
}
