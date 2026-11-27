import { Inject, Injectable } from '@nestjs/common';
import { Prisma, TransactionRunner } from '../../../database';
import type {
  AuditEntry,
  AuditTrail,
  CommentRecord,
  CommentRepository,
  UnitOfWork,
} from '../application/ports';
import { isUuid } from './uuid';
import { userNames } from './user-names';

/** Runs a use case in one transaction on the shared `TransactionRunner` (joins the sync's when there is one). */
@Injectable()
export class PrismaUnitOfWork implements UnitOfWork {
  constructor(@Inject(TransactionRunner) private readonly tx: TransactionRunner) {}

  run<T>(work: () => Promise<T>): Promise<T> {
    return this.tx.run(() => work());
  }
}

const json = (value: AuditEntry['before']): Prisma.InputJsonValue | typeof Prisma.DbNull =>
  value === null ? Prisma.DbNull : (value as Prisma.InputJsonObject);

/** The append-only `audit_log` (a database trigger refuses updates and deletes). */
@Injectable()
export class PrismaAuditTrail implements AuditTrail {
  constructor(@Inject(TransactionRunner) private readonly tx: TransactionRunner) {}

  async append(entries: readonly AuditEntry[]): Promise<void> {
    if (entries.length === 0) return;
    await this.tx.current().auditLog.createMany({
      data: entries.map((e) => ({
        projectId: e.projectId,
        actorId: e.actorId,
        action: e.action,
        entityType: e.entityType,
        entityId: e.entityId,
        before: json(e.before),
        after: json(e.after),
        reason: e.reason,
      })),
    });
  }
}

/** App-only comments on a row; they hang off the stable row, so a re-sync never touches them. */
@Injectable()
export class PrismaCommentRepository implements CommentRepository {
  constructor(@Inject(TransactionRunner) private readonly tx: TransactionRunner) {}

  async list(projectId: string, submittalId: string): Promise<CommentRecord[]> {
    if (!isUuid(submittalId)) return [];
    const db = this.tx.current();
    const rows = await db.comment.findMany({
      where: { projectId, submittalId },
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
    });
    const names = await userNames(db, rows.map((r) => r.authorId));
    return rows.map((r) => ({
      id: r.id,
      submittalId: r.submittalId,
      author: { id: r.authorId, name: names.get(r.authorId) ?? 'Unknown user' },
      body: r.body,
      createdAt: r.createdAt,
    }));
  }

  async insert(input: {
    readonly projectId: string;
    readonly submittalId: string;
    readonly authorId: string;
    readonly body: string;
  }): Promise<CommentRecord> {
    const db = this.tx.current();
    const row = await db.comment.create({
      data: { ...input, createdBy: input.authorId },
    });
    const names = await userNames(db, [row.authorId]);
    return {
      id: row.id,
      submittalId: row.submittalId,
      author: { id: row.authorId, name: names.get(row.authorId) ?? 'Unknown user' },
      body: row.body,
      createdAt: row.createdAt,
    };
  }
}
