import { Inject, Injectable } from '@nestjs/common';
import { TransactionRunner } from '../../../database';
import { UserDirectory, type DirectoryUser } from '../application/user-directory';
import { isUuid, onlyUuids } from './uuid';

const select = { id: true, email: true, name: true } as const;

@Injectable()
export class PrismaUserDirectory extends UserDirectory {
  constructor(@Inject(TransactionRunner) private readonly runner: TransactionRunner) {
    super();
  }

  getUsers(ids: readonly string[]): Promise<DirectoryUser[]> {
    return this.runner.current().user.findMany({
      where: { id: { in: onlyUuids(ids) } },
      select,
      orderBy: { email: 'asc' },
    });
  }

  async getUserNames(ids: readonly string[]): Promise<Map<string, string>> {
    const rows = await this.runner.current().user.findMany({
      where: { id: { in: onlyUuids(ids) } },
      select: { id: true, name: true },
    });
    return new Map(rows.map((r) => [r.id, r.name]));
  }

  listUsersByRole(role: 'ADMIN' | 'TECHNICAL_MANAGER' | 'ENGINEER' | 'VIEWER'): Promise<DirectoryUser[]> {
    return this.runner.current().user.findMany({
      where: { role, status: 'ACTIVE' },
      select,
      orderBy: { email: 'asc' },
    });
  }

  async listProjectMembers(projectId: string): Promise<DirectoryUser[]> {
    if (!isUuid(projectId)) return [];
    return this.runner.current().user.findMany({
      where: { status: 'ACTIVE', memberships: { some: { projectId } } },
      select,
      orderBy: { email: 'asc' },
    });
  }
}
