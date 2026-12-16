import type { CreateLesson } from '@innovo/contracts';
import type { LessonActor } from '@innovo/domain';
import { Injectable } from '@nestjs/common';
import { TransactionRunner, type DbClient, type Prisma } from '../../../database';
import type { LessonQuery, LessonRepository, LessonWrite, StoredLesson } from '../application/ports';
import { WITH_PEOPLE, filterOf, textData, toStoredLesson, unchangedSince, visibleTo, writeData } from './lesson-record';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const orderOf = (sort: LessonQuery['sort']): Prisma.LessonOrderByWithRelationInput[] => {
  const field = sort?.field ?? 'date';
  const direction = sort?.direction ?? 'desc';
  return [{ [field]: direction }, { id: 'asc' }];
};

/** `updatedAt` is the version that conditional writes compare: it moves on every write, also within a millisecond. */
const nextVersion = (read: StoredLesson): Date =>
  new Date(Math.max(Date.now(), Date.parse(read.updatedAt) + 1));

@Injectable()
export class PrismaLessonRepository implements LessonRepository {
  constructor(private readonly tx: TransactionRunner) {}

  private get db(): DbClient {
    return this.tx.current();
  }

  async list(query: LessonQuery, viewer: LessonActor, window: { skip: number; take: number }) {
    const where = filterOf(query, viewer);
    const [total, rows] = await Promise.all([
      this.db.lesson.count({ where }),
      this.db.lesson.findMany({
        where,
        include: WITH_PEOPLE,
        orderBy: orderOf(query.sort),
        skip: window.skip,
        take: window.take,
      }),
    ]);
    return { items: rows.map(toStoredLesson), total };
  }

  async find(lessonId: string, viewer: LessonActor): Promise<StoredLesson | null> {
    if (!UUID.test(lessonId)) return null;
    const where = { id: lessonId, ...visibleTo(viewer) };
    const found = await this.db.lesson.findFirst({ where, include: WITH_PEOPLE });
    return found === null ? null : toStoredLesson(found);
  }

  async create(input: CreateLesson, authorId: string): Promise<StoredLesson> {
    const created = await this.db.lesson.create({
      data: { authorId, createdBy: authorId, ...textData(input) },
      include: WITH_PEOPLE,
    });
    return toStoredLesson(created);
  }

  async save(read: StoredLesson, write: LessonWrite): Promise<StoredLesson | null> {
    const { count } = await this.db.lesson.updateMany({
      where: unchangedSince(read),
      data: { ...writeData(write), updatedAt: nextVersion(read) },
    });
    if (count === 0) return null;
    const saved = await this.db.lesson.findUniqueOrThrow({ where: { id: read.id }, include: WITH_PEOPLE });
    return toStoredLesson(saved);
  }

  async remove(read: StoredLesson): Promise<boolean> {
    const { count } = await this.db.lesson.deleteMany({ where: unchangedSince(read) });
    return count > 0;
  }
}
