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

  /** Keeps every row; only the hidden link to the deleted project goes. */
  async purge(projectId: string): Promise<void> {
    await this.db.issue.updateMany({ where: { projectId }, data: { projectId: null } });
  }
}
