import { Inject, Injectable } from '@nestjs/common';
import { TransactionRunner, isUuid } from '../../../database';
import type { CommentList, CommentRecord, CommentRepository, CommentWindow } from '../application/ports';
import { userNames } from './user-names';

/** App-only comments on a row; they hang off the stable row, so a re-sync never touches them. */
@Injectable()
export class PrismaCommentRepository implements CommentRepository {
  constructor(@Inject(TransactionRunner) private readonly tx: TransactionRunner) {}

  async list(projectId: string, submittalId: string, window: CommentWindow): Promise<CommentList> {
    if (!isUuid(submittalId)) return { items: [], total: 0 };
    const db = this.tx.current();
    const where = { projectId, submittalId };
    // Read from the newest back, then turned into reading order.
    const [latestFirst, total] = await Promise.all([
      db.comment.findMany({ where, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], skip: window.skip, take: window.take }),
      db.comment.count({ where }),
    ]);
    const rows = latestFirst.reverse();
    const names = await userNames(db, rows.map((r) => r.authorId));
    const items = rows.map((r) => ({
      id: r.id,
      submittalId: r.submittalId,
      author: { id: r.authorId, name: names.get(r.authorId) ?? 'Unknown user' },
      body: r.body,
      createdAt: r.createdAt,
    }));
    return { items, total };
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
