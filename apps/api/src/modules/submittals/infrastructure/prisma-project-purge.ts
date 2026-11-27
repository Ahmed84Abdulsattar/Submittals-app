import { Inject, Injectable } from '@nestjs/common';
import { TransactionRunner, purgeProjectCorrections, type DbClient } from '../../../database';
import { SubmittalsProjectPurge, type SubmittalsProjectCounts } from '../application/project-purge';

/** Corrections, comments and attachment records first (foreign keys are Restrict), then the submittal rows. */
@Injectable()
export class PrismaSubmittalsProjectPurge extends SubmittalsProjectPurge {
  constructor(@Inject(TransactionRunner) private readonly runner: TransactionRunner) {
    super();
  }

  private get db(): DbClient {
    return this.runner.current();
  }

  async countsOf(projectId: string): Promise<SubmittalsProjectCounts> {
    const where = { projectId };
    const [submittals, comments, corrections, attachments] = await Promise.all([
      this.db.submittalRow.count({ where }),
      this.db.comment.count({ where }),
      this.db.correction.count({ where }),
      this.db.attachment.count({ where }),
    ]);
    return { submittals, comments, corrections, attachments };
  }

  async purge(projectId: string): Promise<{ readonly storageKeys: readonly string[] }> {
    const where = { projectId };
    const attachments = await this.db.attachment.findMany({ where, select: { storageKey: true } });
    await purgeProjectCorrections(this.db, projectId);
    await this.db.comment.deleteMany({ where });
    await this.db.attachment.deleteMany({ where });
    await this.db.submittalRow.deleteMany({ where });
    return { storageKeys: attachments.map((a) => a.storageKey) };
  }
}
