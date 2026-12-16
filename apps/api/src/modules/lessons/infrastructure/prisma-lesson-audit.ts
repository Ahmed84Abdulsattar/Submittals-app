import { Inject, Injectable } from '@nestjs/common';
import { TransactionRunner } from '../../../database';
import type { LessonAuditEntry, LessonAuditTrail, LessonUnitOfWork } from '../application/ports';

/** `audit_log` writer of lessons (text changes and every review step, ADR-0022); company-wide, so no project (D46). */
@Injectable()
export class PrismaLessonAuditTrail implements LessonAuditTrail {
  constructor(@Inject(TransactionRunner) private readonly runner: TransactionRunner) {}

  async record(entry: LessonAuditEntry): Promise<void> {
    await this.runner.current().auditLog.create({
      data: {
        projectId: null,
        actorId: entry.actorId,
        action: entry.action,
        entityType: 'lesson',
        entityId: entry.lessonId,
        ...(entry.before === null ? {} : { before: { ...entry.before } }),
        ...(entry.after === null ? {} : { after: { ...entry.after } }),
      },
    });
  }
}

@Injectable()
export class PrismaLessonUnitOfWork implements LessonUnitOfWork {
  constructor(@Inject(TransactionRunner) private readonly runner: TransactionRunner) {}

  run<T>(work: () => Promise<T>): Promise<T> {
    return this.runner.run(() => work());
  }
}
