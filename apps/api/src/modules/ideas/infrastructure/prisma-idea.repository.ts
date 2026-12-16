import type { CreateIdea, IdeaStatus, UpdateIdea } from '@innovo/contracts';
import { Injectable } from '@nestjs/common';
import { TransactionRunner, type DbClient, type Prisma } from '../../../database';
import type { IdeaQuery, IdeaRecord, IdeaRepository } from '../application/ports';
import { isUuid } from './uuid';

/** Author, the two counts and the viewer's own vote (at most one row), read with the idea. */
const viewOf = (viewerId: string) =>
  ({
    author: { select: { id: true, name: true } },
    votes: { where: { userId: viewerId }, select: { userId: true } },
    _count: { select: { votes: true, comments: true } },
  }) satisfies Prisma.IdeaInclude;
type IdeaRow = Prisma.IdeaGetPayload<{ include: ReturnType<typeof viewOf> }>;

const toRecord = (r: IdeaRow): IdeaRecord => ({
  id: r.id,
  title: r.title,
  description: r.description,
  category: r.category,
  status: r.status,
  statusNote: r.statusNote,
  author: { id: r.author.id, name: r.author.name },
  voteCount: r._count.votes,
  commentCount: r._count.comments,
  votedByMe: r.votes.length > 0,
  createdAt: r.createdAt.toISOString(),
  updatedAt: r.updatedAt.toISOString(),
});

function filterOf(q: IdeaQuery): Prisma.IdeaWhereInput {
  const text = q.q?.trim();
  return {
    ...(q.status === undefined || q.status.length === 0 ? {} : { status: { in: [...q.status] } }),
    ...(text ? { title: { contains: text, mode: 'insensitive' } } : {}),
  };
}

/** Most votes first by default; equal votes: newest first, then the id, so pages never overlap. */
function orderOf(sort: IdeaQuery['sort']): Prisma.IdeaOrderByWithRelationInput[] {
  const direction = sort?.direction ?? 'desc';
  if (sort?.field === 'createdAt') return [{ createdAt: direction }, { id: 'asc' }];
  return [{ votes: { _count: direction } }, { createdAt: 'desc' }, { id: 'asc' }];
}

@Injectable()
export class PrismaIdeaRepository implements IdeaRepository {
  constructor(private readonly tx: TransactionRunner) {}

  private get db(): DbClient {
    return this.tx.current();
  }

  async list(query: IdeaQuery, viewerId: string, window: { skip: number; take: number }) {
    const where = filterOf(query);
    const [total, rows] = await Promise.all([
      this.db.idea.count({ where }),
      this.db.idea.findMany({
        where,
        include: viewOf(viewerId),
        orderBy: orderOf(query.sort),
        skip: window.skip,
        take: window.take,
      }),
    ]);
    return { items: rows.map(toRecord), total };
  }

  async find(ideaId: string, viewerId: string): Promise<IdeaRecord | null> {
    if (!isUuid(ideaId)) return null;
    const found = await this.db.idea.findUnique({ where: { id: ideaId }, include: viewOf(viewerId) });
    return found === null ? null : toRecord(found);
  }

  async findForChange(ideaId: string, viewerId: string): Promise<IdeaRecord | null> {
    if (!isUuid(ideaId)) return null;
    await this.db.$queryRaw<{ id: string }[]>`SELECT id FROM ideas WHERE id = ${ideaId}::uuid FOR UPDATE`;
    return this.find(ideaId, viewerId);
  }

  async create(input: CreateIdea, authorId: string): Promise<string> {
    const { title, description, category = null } = input;
    const { id } = await this.db.idea.create({
      data: { title, description, category, authorId, createdBy: authorId },
      select: { id: true },
    });
    return id;
  }

  async updateText(ideaId: string, patch: UpdateIdea): Promise<void> {
    await this.db.idea.update({ where: { id: ideaId }, data: { ...patch }, select: { id: true } });
  }

  async setStatus(ideaId: string, status: IdeaStatus, note: string | null): Promise<void> {
    await this.db.idea.update({ where: { id: ideaId }, data: { status, statusNote: note }, select: { id: true } });
  }

  async remove(ideaId: string): Promise<void> {
    await this.db.idea.deleteMany({ where: { id: ideaId } });
  }

  /** Insert or nothing: the runtime role may not update a vote (migration 20261214110000), so never an upsert. */
  async addVote(ideaId: string, userId: string): Promise<void> {
    await this.db.ideaVote.createMany({ data: [{ ideaId, userId }], skipDuplicates: true });
  }

  async removeVote(ideaId: string, userId: string): Promise<void> {
    await this.db.ideaVote.deleteMany({ where: { ideaId, userId } });
  }
}
