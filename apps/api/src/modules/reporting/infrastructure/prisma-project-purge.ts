import { Inject, Injectable } from '@nestjs/common';
import { TransactionRunner, purgeProjectSnapshots, type DbClient } from '../../../database';
import { ReportingProjectPurge } from '../application/project-purge';

/** Snapshot rows first (foreign key Restrict), then the snapshot versions. */
@Injectable()
export class PrismaReportingProjectPurge extends ReportingProjectPurge {
  constructor(@Inject(TransactionRunner) private readonly runner: TransactionRunner) {
    super();
  }

  private get db(): DbClient {
    return this.runner.current();
  }

  async countsOf(projectId: string): Promise<{ readonly monthSnapshots: number }> {
    return { monthSnapshots: await this.db.monthSnapshot.count({ where: { projectId } }) };
  }

  async purge(projectId: string): Promise<void> {
    await purgeProjectSnapshots(this.db, projectId);
  }
}
