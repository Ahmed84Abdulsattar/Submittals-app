import { Inject, Injectable } from '@nestjs/common';
import { Prisma, TransactionRunner, type DbClient } from '../../../database';
import type { AttemptLog, AuditEntry, AuditTrail, LoginAttempt } from '../application';

/** Sign-in attempts (`login_attempts`): the counter of addresses without an account and the security record. */
@Injectable()
export class PrismaAttemptLog implements AttemptLog {
  constructor(@Inject(TransactionRunner) private readonly runner: TransactionRunner) {}

  private get db(): DbClient {
    return this.runner.current();
  }

  async record(attempt: LoginAttempt): Promise<void> {
    await this.db.loginAttempt.create({
      data: {
        email: attempt.email,
        userId: attempt.userId,
        succeeded: attempt.succeeded,
        reason: attempt.reason,
        ip: attempt.ip,
        attemptedAt: attempt.at,
      },
    });
  }

  /** Wrong-password-type failures only: attempts refused while locked do not extend the lock. */
  failuresSince(email: string, since: Date): Promise<number> {
    return this.db.loginAttempt.count({
      where: {
        email,
        succeeded: false,
        attemptedAt: { gte: since },
        OR: [{ reason: null }, { reason: { not: 'LOCKED' } }],
      },
    });
  }

  /** Counted failures oldest first (index email + attempted_at); at most the last 200 (a day of 5-minute tries). */
  async failureTimes(email: string, since: Date): Promise<Date[]> {
    const rows = await this.db.loginAttempt.findMany({
      where: {
        email,
        succeeded: false,
        attemptedAt: { gte: since },
        OR: [{ reason: null }, { reason: { not: 'LOCKED' } }],
      },
      select: { attemptedAt: true },
      orderBy: { attemptedAt: 'desc' },
      take: 200,
    });
    return rows.map((r) => r.attemptedAt).reverse();
  }
}

/** `audit_log` writer of identity (user.created, user.updated, user.password_reset, user.password_changed). */
@Injectable()
export class PrismaAuditTrail implements AuditTrail {
  constructor(@Inject(TransactionRunner) private readonly runner: TransactionRunner) {}

  async record(entry: AuditEntry): Promise<void> {
    await this.runner.current().auditLog.create({
      data: {
        actorId: entry.actorId,
        action: entry.action,
        entityType: entry.entityType,
        entityId: entry.entityId,
        ip: entry.ip ?? null,
        ...(entry.after === undefined
          ? {}
          : { after: JSON.parse(JSON.stringify(entry.after)) as Prisma.InputJsonObject }),
      },
    });
  }
}
