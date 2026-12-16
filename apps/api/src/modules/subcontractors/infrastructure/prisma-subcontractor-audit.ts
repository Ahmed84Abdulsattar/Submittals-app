import { Inject, Injectable } from '@nestjs/common';
import { TransactionRunner } from '../../../database';
import type { SubcontractorMergeAudit, SubcontractorMergeAuditEntry, SubcontractorUnitOfWork } from '../application/ports';

/** `audit_log` writer of the merged names; company-wide, so no project. */
@Injectable()
export class PrismaSubcontractorMergeAudit implements SubcontractorMergeAudit {
  constructor(@Inject(TransactionRunner) private readonly runner: TransactionRunner) {}

  async record(entry: SubcontractorMergeAuditEntry): Promise<void> {
    await this.runner.current().auditLog.create({
      data: {
        projectId: null,
        actorId: entry.actorId,
        action: entry.action,
        entityType: 'subcontractor_alias',
        entityId: entry.mergeId,
        reason: entry.reason,
        ...(entry.before === null ? {} : { before: { ...entry.before } }),
        ...(entry.after === null ? {} : { after: { ...entry.after } }),
      },
    });
  }
}

@Injectable()
export class PrismaSubcontractorUnitOfWork implements SubcontractorUnitOfWork {
  constructor(@Inject(TransactionRunner) private readonly runner: TransactionRunner) {}

  run<T>(work: () => Promise<T>): Promise<T> {
    return this.runner.run(() => work());
  }
}
