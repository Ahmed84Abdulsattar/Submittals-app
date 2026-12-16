import { Inject, Injectable } from '@nestjs/common';
import { TransactionRunner } from '../../../database';
import type { StoredIssue } from '../application/ports';
import { ProjectIssues } from '../application/project-issues';
import { toIssue } from './prisma-issue.repository';

@Injectable()
export class PrismaProjectIssues extends ProjectIssues {
  constructor(@Inject(TransactionRunner) private readonly runner: TransactionRunner) {
    super();
  }

  async namingProject(projectId: string): Promise<readonly StoredIssue[]> {
    const found = await this.runner.current().issue.findMany({
      where: { projectIds: { has: projectId } },
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
    });
    return found.map(toIssue);
  }
}
