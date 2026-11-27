import { Inject, Injectable } from '@nestjs/common';
import { TransactionRunner } from '../../../database';
import type { IssueAuditEntry, IssueAuditTrail, IssueUnitOfWork } from '../application/ports';

/** `audit_log` writer of issues (issue.closed, issue.reopened); company-wide, so no project (D46). */
@Injectable()
export class PrismaIssueAuditTrail implements IssueAuditTrail {
  constructor(@Inject(TransactionRunner) private readonly runner: TransactionRunner) {}

  async record(entry: IssueAuditEntry): Promise<void> {
    await this.runner.current().auditLog.create({
      data: {
        projectId: null,
        actorId: entry.actorId,
        action: entry.action,
        entityType: 'issue',
        entityId: entry.issueId,
        before: { status: entry.from },
        after: { status: entry.to },
      },
    });
  }
}

@Injectable()
export class PrismaIssueUnitOfWork implements IssueUnitOfWork {
  constructor(@Inject(TransactionRunner) private readonly runner: TransactionRunner) {}

  run<T>(work: () => Promise<T>): Promise<T> {
    return this.runner.run(() => work());
  }
}
