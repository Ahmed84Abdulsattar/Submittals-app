import { Inject, Injectable } from '@nestjs/common';
import { TransactionRunner } from '../../../database';
import type { IdeaAuditEntry, IdeaAuditTrail, IdeaUnitOfWork } from '../application/ports';

/** `audit_log` writer of the ideas board (idea.* actions); company-wide, so no project. */
@Injectable()
export class PrismaIdeaAuditTrail implements IdeaAuditTrail {
  constructor(@Inject(TransactionRunner) private readonly runner: TransactionRunner) {}

  async record(entry: IdeaAuditEntry): Promise<void> {
    await this.runner.current().auditLog.create({
      data: {
        projectId: null,
        actorId: entry.actorId,
        action: entry.action,
        entityType: entry.entityType,
        entityId: entry.entityId,
        ...(entry.before === null ? {} : { before: { ...entry.before } }),
        ...(entry.after === null ? {} : { after: { ...entry.after } }),
      },
    });
  }
}

@Injectable()
export class PrismaIdeaUnitOfWork implements IdeaUnitOfWork {
  constructor(@Inject(TransactionRunner) private readonly runner: TransactionRunner) {}

  run<T>(work: () => Promise<T>): Promise<T> {
    return this.runner.run(() => work());
  }
}
