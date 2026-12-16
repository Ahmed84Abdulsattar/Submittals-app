import type { CreateLesson, Lesson, LessonChange, LessonListQuery } from '@innovo/contracts';
import type { LessonActor } from '@innovo/domain';

/** Filters of GET /lessons. Company-wide (D46, ADR-0017 B): no project, the hidden link of older lessons is ignored. */
export type LessonQuery = Omit<LessonListQuery, 'page' | 'pageSize'>;

/** The whole record, with the proposed change whoever may read it. `viewLesson` makes the answer for one viewer. */
export interface StoredLesson extends Omit<Lesson, 'changePending' | 'pendingChange'> {
  readonly change: LessonChange | null;
}

/** A proposed change as it is stored: the proposer by id. */
export interface LessonChangeWrite extends CreateLesson {
  readonly status: LessonChange['status'];
  readonly proposedById: string;
  readonly proposedAt: string;
  readonly reviewNote: string | null;
}

/** The fields one action changes. `change: null` removes the proposed change. */
export interface LessonWrite extends Partial<CreateLesson> {
  readonly status?: Lesson['status'];
  readonly reviewNote?: string | null;
  readonly submittedAt?: string;
  readonly reviewedById?: string;
  readonly reviewedAt?: string;
  readonly change?: LessonChangeWrite | null;
}

export interface LessonRepository {
  /** Only lessons the viewer may see (ADR-0022), decided in the query so that the count and the pages are right. */
  list(
    query: LessonQuery,
    viewer: LessonActor,
    window: { readonly skip: number; readonly take: number },
  ): Promise<{ readonly items: readonly StoredLesson[]; readonly total: number }>;
  /** Null when there is no such lesson or the viewer may not see it. */
  find(lessonId: string, viewer: LessonActor): Promise<StoredLesson | null>;
  /** Stored without a project (project_id NULL), as a draft. */
  create(input: CreateLesson, authorId: string): Promise<StoredLesson>;
  /**
   * Writes only when the lesson is still as `read` (same review state and version), else null: someone else's action
   * came first. Every write moves `updatedAt`. Never touches the hidden project link.
   */
  save(read: StoredLesson, write: LessonWrite): Promise<StoredLesson | null>;
  /** Deletes only when the lesson is still as `read`, else false. */
  remove(read: StoredLesson): Promise<boolean>;
}
export const LESSON_REPOSITORY = Symbol('LESSON_REPOSITORY');

/** What the audit keeps of a lesson: its text (enough to rebuild it), its review status and the reviewer's note. */
export type LessonAuditFields = Partial<CreateLesson & { readonly status: string; readonly note: string }>;

export type LessonAuditAction =
  | 'lesson.created'
  | 'lesson.updated'
  | 'lesson.deleted'
  | 'lesson.submitted'
  | 'lesson.approved'
  | 'lesson.returned'
  | 'lesson.change_proposed'
  | 'lesson.change_approved'
  | 'lesson.change_returned'
  | 'lesson.change_withdrawn';

/** One `audit_log` entry of a lesson (security review L5); company-wide, so no project (D46). */
export interface LessonAuditEntry {
  readonly actorId: string;
  readonly action: LessonAuditAction;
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
