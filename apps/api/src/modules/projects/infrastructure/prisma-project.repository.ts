import { Inject, Injectable } from '@nestjs/common';
import { projectCodeKey } from '@innovo/domain';
import { Prisma, TransactionRunner, type DbClient } from '../../../database';
import type { NewProject, ProjectHeader, ProjectPatch, ProjectRepository } from '../application';
import { ProjectCodeTakenError, type ProjectStatus } from '../domain';
import { onlyUuids, isUuid } from './uuid';

type ProjectRow = Prisma.ProjectGetPayload<object>;

const toHeader = (row: ProjectRow): ProjectHeader => ({
  id: row.id,
  code: row.code,
  name: row.name,
  client: row.client,
  consultant: row.consultant,
  mainContractor: row.mainContractor,
  reviewDaysRev0: row.reviewDaysRev0,
  reviewDaysResubmission: row.reviewDaysResubmission,
  status: row.status,
  rejectionTarget: row.rejectionTarget.toNumber(),
  excelAgeWarningDays: row.excelAgeWarningDays,
  lastSyncedAt: row.lastSyncedAt,
});

/** `projects` in PostgreSQL. Queries through the ambient transaction when a use case runs inside one. */
@Injectable()
export class PrismaProjectRepository implements ProjectRepository {
  constructor(@Inject(TransactionRunner) private readonly runner: TransactionRunner) {}

  private get db(): DbClient {
    return this.runner.current();
  }

  async findById(id: string): Promise<ProjectHeader | null> {
    if (!isUuid(id)) return null;
    const row = await this.db.project.findUnique({ where: { id } });
    return row === null ? null : toHeader(row);
  }

  async findByCode(code: string): Promise<ProjectHeader | null> {
    const row = await this.db.project.findFirst({
      where: { code: { equals: projectCodeKey(code), mode: 'insensitive' } },
    });
    return row === null ? null : toHeader(row);
  }

  async list(filter: {
    readonly ids?: readonly string[];
    readonly status?: ProjectStatus;
  }): Promise<ProjectHeader[]> {
    const rows = await this.db.project.findMany({
      where: {
        ...(filter.ids === undefined ? {} : { id: { in: onlyUuids(filter.ids) } }),
        ...(filter.status === undefined ? {} : { status: filter.status }),
      },
      orderBy: { code: 'asc' },
    });
    return rows.map(toHeader);
  }

  async create(project: NewProject, at: Date): Promise<ProjectHeader> {
    const template = await this.db.templateVersion.findFirst({
      orderBy: { createdAt: 'asc' },
      select: { id: true },
    });
    try {
      const row = await this.db.project.create({
        data: {
          code: project.code,
          name: project.name,
          status: 'ACTIVE',
          reviewDaysRev0: project.reviewDaysRev0,
          reviewDaysResubmission: project.reviewDaysResubmission,
          rejectionTarget: project.rejectionTarget,
          templateVersionId: template?.id ?? null,
          approvedAt: at,
          approvedBy: project.createdBy,
          createdBy: project.createdBy,
        },
      });
      return toHeader(row);
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002')
        throw new ProjectCodeTakenError(project.code);
      throw error;
    }
  }

  async activate(id: string, approvedBy: string, at: Date): Promise<void> {
    await this.db.project.update({
      where: { id },
      data: { status: 'ACTIVE', approvedAt: at, approvedBy },
    });
  }

  async update(id: string, patch: ProjectPatch): Promise<void> {
    await this.db.project.update({ where: { id }, data: { ...patch } });
  }
}
