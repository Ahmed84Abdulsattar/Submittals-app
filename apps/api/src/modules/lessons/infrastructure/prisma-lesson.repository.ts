import type { CreateLesson, Lesson, UpdateLesson } from '@innovo/contracts';
import { Injectable } from '@nestjs/common';
import { TransactionRunner, type DbClient, type Prisma } from '../../../database';
import type { LessonQuery, LessonRepository } from '../application/ports';

const WITH_AUTHOR = { author: { select: { id: true, name: true } } } satisfies Prisma.LessonInclude;
type LessonRecord = Prisma.LessonGetPayload<{ include: typeof WITH_AUTHOR }>;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const day = (value: string): Date => new Date(`${value}T00:00:00Z`);

const toLesson = (r: LessonRecord): Lesson => ({
  id: r.id,
  title: r.title,
  date: r.date.toISOString().slice(0, 10),
  description: r.description,
  recommendation: r.recommendation,
  author: { id: r.author.id, name: r.author.name },
  createdAt: r.createdAt.toISOString(),
  updatedAt: r.updatedAt.toISOString(),
});

/** Company-wide (D46): the hidden project link of older lessons is never a filter. */
function filterOf(q: LessonQuery): Prisma.LessonWhereInput {
  const text = q.q?.trim();
  const range = {
    ...(q.dateFrom === undefined ? {} : { gte: day(q.dateFrom) }),
    ...(q.dateTo === undefined ? {} : { lte: day(q.dateTo) }),
  };
  return {
    ...(Object.keys(range).length === 0 ? {} : { date: range }),
    ...(text ? { searchText: { contains: text, mode: 'insensitive' } } : {}),
  };
}

const orderOf = (sort: LessonQuery['sort']): Prisma.LessonOrderByWithRelationInput[] => {
  const field = sort?.field ?? 'date';
  const direction = sort?.direction ?? 'desc';
  return [{ [field]: direction }, { id: 'asc' }];
};

@Injectable()
export class PrismaLessonRepository implements LessonRepository {
  constructor(private readonly tx: TransactionRunner) {}

  private get db(): DbClient {
    return this.tx.current();
  }

  async list(query: LessonQuery, window: { skip: number; take: number }) {
    const where = filterOf(query);
    const [total, rows] = await Promise.all([
      this.db.lesson.count({ where }),
      this.db.lesson.findMany({
        where,
        include: WITH_AUTHOR,
        orderBy: orderOf(query.sort),
        skip: window.skip,
        take: window.take,
      }),
    ]);
    return { items: rows.map(toLesson), total };
  }

  async find(lessonId: string): Promise<Lesson | null> {
    if (!UUID.test(lessonId)) return null;
    const found = await this.db.lesson.findUnique({ where: { id: lessonId }, include: WITH_AUTHOR });
    return found === null ? null : toLesson(found);
  }

  async create(input: CreateLesson, authorId: string): Promise<Lesson> {
    const created = await this.db.lesson.create({
      data: { authorId, createdBy: authorId, ...input, date: day(input.date) },
      include: WITH_AUTHOR,
    });
    return toLesson(created);
  }

  async update(lessonId: string, patch: UpdateLesson): Promise<Lesson | null> {
    if ((await this.find(lessonId)) === null) return null;
    const { date, ...rest } = patch;
    const updated = await this.db.lesson.update({
      where: { id: lessonId },
      data: { ...rest, ...(date === undefined ? {} : { date: day(date) }) },
      include: WITH_AUTHOR,
    });
    return toLesson(updated);
  }

  async remove(lessonId: string): Promise<boolean> {
    if (!UUID.test(lessonId)) return false;
    const { count } = await this.db.lesson.deleteMany({ where: { id: lessonId } });
    return count > 0;
  }
}
