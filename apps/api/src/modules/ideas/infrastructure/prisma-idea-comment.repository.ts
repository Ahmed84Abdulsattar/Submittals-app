import { Injectable } from '@nestjs/common';
import { TransactionRunner, type DbClient, type Prisma } from '../../../database';
import type { IdeaCommentRecord, IdeaCommentRepository } from '../application/ports';
import { isUuid } from './uuid';

const WITH_AUTHOR = { author: { select: { id: true, name: true } } } satisfies Prisma.IdeaCommentInclude;
/** The newest comments of one idea that are listed; far above what one idea gets. */
const MAX_LISTED = 500;
type CommentRow = Prisma.IdeaCommentGetPayload<{ include: typeof WITH_AUTHOR }>;

const toRecord = (r: CommentRow): IdeaCommentRecord => ({
  id: r.id,
  ideaId: r.ideaId,
  text: r.text,
  author: { id: r.author.id, name: r.author.name },
  createdAt: r.createdAt.toISOString(),
});

@Injectable()
export class PrismaIdeaCommentRepository implements IdeaCommentRepository {
  constructor(private readonly tx: TransactionRunner) {}

  private get db(): DbClient {
    return this.tx.current();
  }

  async listOf(ideaId: string): Promise<readonly IdeaCommentRecord[]> {
    const rows = await this.db.ideaComment.findMany({
      where: { ideaId },
      include: WITH_AUTHOR,
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: MAX_LISTED,
    });
    return rows.reverse().map(toRecord);
  }

  async find(ideaId: string, commentId: string): Promise<IdeaCommentRecord | null> {
    if (!isUuid(ideaId) || !isUuid(commentId)) return null;
    const found = await this.db.ideaComment.findFirst({ where: { id: commentId, ideaId }, include: WITH_AUTHOR });
    return found === null ? null : toRecord(found);
  }

  async create(ideaId: string, text: string, authorId: string): Promise<IdeaCommentRecord> {
    return toRecord(await this.db.ideaComment.create({ data: { ideaId, text, authorId }, include: WITH_AUTHOR }));
  }

  async remove(commentId: string): Promise<boolean> {
    const { count } = await this.db.ideaComment.deleteMany({ where: { id: commentId } });
    return count > 0;
  }
}
