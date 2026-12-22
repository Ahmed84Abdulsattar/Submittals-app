import { Inject, Injectable } from '@nestjs/common';
import { TransactionRunner, isUuid } from '../../../database';
import type { CommentRecord, CommentRepository } from '../application/ports';
import { userNames } from './user-names';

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
