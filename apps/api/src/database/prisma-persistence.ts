import { Inject, Injectable } from '@nestjs/common';
import type { AuditRecord, AuditTrail, UnitOfWork, UnitOfWorkOptions } from '../platform/persistence';
import type { Prisma } from './generated/client';
import { TransactionRunner } from './transaction-runner';

/** The one unit of work of every module: a transaction of the shared runner (a nested run joins the outer one). */
@Injectable()
export class PrismaUnitOfWork implements UnitOfWork {
  constructor(@Inject(TransactionRunner) private readonly runner: TransactionRunner) {}

  run<T>(work: () => Promise<T>, options: UnitOfWorkOptions = {}): Promise<T> {
    return this.runner.run(() => work(), {
      ...(options.consistent === true ? { isolationLevel: 'RepeatableRead' as const } : {}),
      ...(options.timeoutMs === undefined ? {} : { timeoutMs: options.timeoutMs }),
    });
  }
}

/** A JSON column value: a plain copy of the object (dates as ISO text), or nothing for a missing one. */
const json = (value: object | null | undefined): Prisma.InputJsonObject | undefined =>
  value === null || value === undefined ? undefined : (JSON.parse(JSON.stringify(value)) as Prisma.InputJsonObject);

const rowOf = (entry: AuditRecord): Prisma.AuditLogCreateManyInput => ({
  projectId: entry.projectId,
  actorId: entry.actorId,
  action: entry.action,
  entityType: entry.entityType,
  entityId: entry.entityId,
  before: json(entry.before),
  after: json(entry.after),
  reason: entry.reason ?? null,
  ip: entry.ip ?? null,
});

/** The one writer of the append-only `audit_log` (a database trigger refuses updates and deletes); joins the running transaction. */
@Injectable()
export class PrismaAuditTrail implements AuditTrail {
  constructor(@Inject(TransactionRunner) private readonly runner: TransactionRunner) {}

  async record(entry: AuditRecord): Promise<void> {
    await this.runner.current().auditLog.create({ data: rowOf(entry) });
  }

  async append(entries: readonly AuditRecord[]): Promise<void> {
    if (entries.length === 0) return;
    await this.runner.current().auditLog.createMany({ data: entries.map(rowOf) });
  }
}
