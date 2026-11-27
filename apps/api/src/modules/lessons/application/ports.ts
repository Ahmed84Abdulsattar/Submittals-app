import type { CreateLesson, Lesson, UpdateLesson } from '@innovo/contracts';

/** Filters of GET /lessons. Company-wide (D46, ADR-0017 B): no project, the hidden link of older lessons is ignored. */
export interface LessonQuery {
  readonly q?: string | undefined;
  readonly dateFrom?: string | undefined;
  readonly dateTo?: string | undefined;
  readonly sort?:
    | { readonly field: 'date' | 'title' | 'createdAt'; readonly direction: 'asc' | 'desc' }
    | undefined;
}

export interface LessonRepository {
  list(
    query: LessonQuery,
    window: { readonly skip: number; readonly take: number },
  ): Promise<{ readonly items: readonly Lesson[]; readonly total: number }>;
  find(lessonId: string): Promise<Lesson | null>;
  /** Stored without a project (project_id NULL). */
  create(input: CreateLesson, authorId: string): Promise<Lesson>;
  /** Null when there is no such lesson; never touches the hidden project link. */
  update(lessonId: string, patch: UpdateLesson): Promise<Lesson | null>;
  /** False when there is no such lesson. */
  remove(lessonId: string): Promise<boolean>;
}
export const LESSON_REPOSITORY = Symbol('LESSON_REPOSITORY');

/** The text of a lesson as the audit keeps it (enough to rebuild a deleted or overwritten lesson). */
export type LessonAuditFields = Partial<Pick<Lesson, 'title' | 'date' | 'description' | 'recommendation'>>;

/** One `audit_log` entry of a lesson (security review L5); company-wide, so no project (D46). */
export interface LessonAuditEntry {
  readonly actorId: string;
  readonly action: 'lesson.created' | 'lesson.updated' | 'lesson.deleted';
  readonly lessonId: string;
  readonly before: LessonAuditFields | null;
  readonly after: LessonAuditFields | null;
}

export interface LessonAuditTrail {
  record(entry: LessonAuditEntry): Promise<void>;
}
export const LESSON_AUDIT = Symbol('LESSON_AUDIT');

/** Runs a lesson write and its audit entry in one transaction. */
export interface LessonUnitOfWork {
  run<T>(work: () => Promise<T>): Promise<T>;
}
export const LESSON_UNIT_OF_WORK = Symbol('LESSON_UNIT_OF_WORK');
