import type { CreateLesson, ReviewLesson } from '@innovo/contracts';
import { canSeeLesson, isWaitingForReview, type LessonActor } from '@innovo/domain';
import type { Clock } from '../../../platform/clock';
import { DecideLesson, ProposeChange, SubmitLesson, WithdrawChange } from './lesson-review-use-cases';
import { AddLesson, ChangeLesson, DeleteLesson, GetLesson, ListLessons } from './lesson-use-cases';
import { reviewStateOf } from './lesson-view';
import { LessonWriter } from './lesson-writer';
import type { LessonAuditEntry, LessonQuery, LessonRepository, LessonWrite, StoredLesson } from './ports';

export const author: LessonActor = { id: 'author', canApprove: false };
export const other: LessonActor = { id: 'other', canApprove: false };
export const admin: LessonActor = { id: 'admin', canApprove: true };

export const text: CreateLesson = { title: 'Crane', date: '2026-10-01', description: 'd', recommendation: 'r' };
export const NOW = '2026-12-15T08:00:00.000Z';

const CREATED = Date.parse('2026-10-19T08:00:00.000Z');
const named = (id: string) => ({ id, name: `Name of ${id}` });

/** In-memory lessons with the port's promises: visibility in the read, conditional writes, `updatedAt` as the version. */
export class MemoryLessons implements LessonRepository {
  items: StoredLesson[] = [];
  lastQuery: LessonQuery | undefined;
  /** Runs once between the read and the write of an action: what somebody else does at the same moment. */
  meanwhile: (() => void) | undefined;

  list(query: LessonQuery, viewer: LessonActor, w: { skip: number; take: number }) {
    this.lastQuery = query;
    const visible = this.items.filter(
      (l) =>
        canSeeLesson(reviewStateOf(l), viewer) && (query.review === undefined || isWaitingForReview(reviewStateOf(l))),
    );
    return Promise.resolve({ items: visible.slice(w.skip, w.skip + w.take), total: visible.length });
  }

  find(id: string, viewer: LessonActor) {
    const found = this.items.find((l) => l.id === id);
    return Promise.resolve(found !== undefined && canSeeLesson(reviewStateOf(found), viewer) ? found : null);
  }

  create(input: CreateLesson, authorId: string): Promise<StoredLesson> {
    const at = new Date(CREATED).toISOString();
    const lesson: StoredLesson = {
      ...input,
      id: `l${this.items.length + 1}`,
      author: named(authorId),
      status: 'DRAFT',
      reviewNote: null,
      submittedAt: null,
      reviewedBy: null,
      reviewedAt: null,
      change: null,
      createdAt: at,
      updatedAt: at,
    };
    this.items.push(lesson);
    return Promise.resolve(lesson);
  }

  save(read: StoredLesson, write: LessonWrite): Promise<StoredLesson | null> {
    this.interrupt();
    const current = this.items.find((l) => l.id === read.id);
    if (current === undefined || current.updatedAt !== read.updatedAt) return Promise.resolve(null);
    const next = this.written(current, write);
    this.items = this.items.map((l) => (l.id === next.id ? next : l));
    return Promise.resolve(next);
  }

  remove(read: StoredLesson): Promise<boolean> {
    this.interrupt();
    const same = this.items.some((l) => l.id === read.id && l.updatedAt === read.updatedAt);
    if (same) this.items = this.items.filter((l) => l.id !== read.id);
    return Promise.resolve(same);
  }

  /** Somebody else's write, applied at once. */
  touch(id: string, write: LessonWrite): void {
    this.items = this.items.map((l) => (l.id === id ? this.written(l, write) : l));
  }

  private interrupt(): void {
    const run = this.meanwhile;
    this.meanwhile = undefined;
    run?.();
  }

  private written(current: StoredLesson, write: LessonWrite): StoredLesson {
    const { reviewedById, change, ...plain } = write;
    const moved = { ...current, ...plain, updatedAt: new Date(Date.parse(current.updatedAt) + 1).toISOString() };
    return {
      ...moved,
      ...(reviewedById === undefined ? {} : { reviewedBy: named(reviewedById) }),
      ...(change === undefined ? {} : { change: change === null ? null : changeOf(change) }),
    };
  }
}

function changeOf({ proposedById, ...change }: NonNullable<LessonWrite['change']>): StoredLesson['change'] {
  return { ...change, proposedBy: named(proposedById) };
}

class MemoryAudit {
  readonly entries: LessonAuditEntry[] = [];
  record(entry: LessonAuditEntry): Promise<void> {
    this.entries.push(entry);
    return Promise.resolve();
  }
}

const directly = { run: <T>(work: () => Promise<T>) => work() };
const clock: Clock = { now: () => new Date(NOW), today: () => NOW.slice(0, 10) };

/** Every use case of the module on one in-memory repository and audit. */
export function lessonApp() {
  const lessons = new MemoryLessons();
  const audit = new MemoryAudit();
  const writer = new LessonWriter(lessons, audit, directly);
  const get = new GetLesson(lessons);
  const review = new DecideLesson(writer, clock);
  return {
    lessons,
    audit,
    list: new ListLessons(lessons),
    get,
    add: new AddLesson(lessons, audit, directly),
    change: new ChangeLesson(writer),
    remove: new DeleteLesson(writer),
    submit: new SubmitLesson(writer, clock),
    review,
    /** A decision on the lesson as it is now. */
    decide: async (id: string, decision: Omit<ReviewLesson, 'expectedUpdatedAt'>, actor: LessonActor) =>
      review.execute(id, { ...decision, expectedUpdatedAt: (await get.execute(id, admin)).updatedAt }, actor),
    propose: new ProposeChange(writer, clock),
    withdraw: new WithdrawChange(writer),
  };
}

export type LessonApp = ReturnType<typeof lessonApp>;

/** A lesson of `author`, submitted. */
export async function submitted(app: LessonApp): Promise<string> {
  const { id } = await app.add.execute(text, author);
  await app.submit.execute(id, author);
  return id;
}

/** A lesson of `author`, approved by `admin`. */
export async function approved(app: LessonApp): Promise<string> {
  const id = await submitted(app);
  await app.decide(id, { decision: 'approve' }, admin);
  return id;
}
