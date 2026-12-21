import { Inject, Injectable } from '@nestjs/common';
import { Prisma, TransactionRunner } from '../../../database';
import type { AuditEntry, AuditTrail, UnitOfWork } from '../application';

/** `audit_log` writer of projects (project.created, project.updated, project.members_replaced, ...). */
@Injectable()
export class PrismaProjectsAuditTrail implements AuditTrail {
  constructor(@Inject(TransactionRunner) private readonly runner: TransactionRunner) {}

  async record(entry: AuditEntry): Promise<void> {
    await this.runner.current().auditLog.create({
      data: {
        projectId: entry.projectId,
        actorId: entry.actorId,
        action: entry.action,
        entityType: entry.entityType,
        entityId: entry.entityId,
        ...(entry.after === undefined
          ? {}
          : { after: JSON.parse(JSON.stringify(entry.after)) as Prisma.InputJsonObject }),
      },
    });
  }
}

@Injectable()
export class PrismaProjectsUnitOfWork implements UnitOfWork {
  constructor(@Inject(TransactionRunner) private readonly runner: TransactionRunner) {}

  run<T>(work: () => Promise<T>): Promise<T> {
    return this.runner.run(() => work());
  }
}
