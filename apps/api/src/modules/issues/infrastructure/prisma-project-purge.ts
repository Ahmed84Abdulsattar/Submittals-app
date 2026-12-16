import { Inject, Injectable } from '@nestjs/common';
import { TransactionRunner, type DbClient } from '../../../database';
import { IssuesProjectPurge } from '../application/project-purge';

@Injectable()
export class PrismaIssuesProjectPurge extends IssuesProjectPurge {
  constructor(@Inject(TransactionRunner) private readonly runner: TransactionRunner) {
    super();
  }

  private get db(): DbClient {
    return this.runner.current();
  }

  /** Keeps every row; only the links to the deleted project go (the legacy project_id and its entry in project_ids). */
  async purge(projectId: string): Promise<void> {
    await this.db.issue.updateMany({ where: { projectId }, data: { projectId: null } });
    await this.db.$executeRaw`UPDATE "issues" SET "project_ids" = array_remove("project_ids", ${projectId}::uuid) WHERE ${projectId}::uuid = ANY("project_ids")`;
  }
}
