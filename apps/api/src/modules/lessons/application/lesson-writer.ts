import type { Lesson } from '@innovo/contracts';
import { LessonReviewError, assertLessonAction, type LessonAction, type LessonActor } from '@innovo/domain';
import { Inject, Injectable } from '@nestjs/common';
import { AUDIT_TRAIL, UNIT_OF_WORK, type AuditRecord, type AuditTrail, type UnitOfWork } from '../../../platform/persistence';
import { LessonNotFoundError } from '../domain/errors';
import { reviewStateOf, textOf, viewLesson } from './lesson-view';
import {
  LESSON_REPOSITORY,
  type LessonAuditEntry,
  type LessonRepository,
  type LessonWrite,
  type StoredLesson,
} from './ports';

/** What an allowed action does: the fields it writes and its audit entry. */
export interface LessonPlan {
  readonly write: LessonWrite;
  readonly audit: Pick<LessonAuditEntry, 'action' | 'before' | 'after'>;
}

export interface LessonStep {
  readonly lessonId: string;
  readonly actor: LessonActor;
  readonly action: LessonAction;
  /** The `updatedAt` the caller acted on; a lesson that moved on since is refused. */
  readonly expectedUpdatedAt?: string | undefined;
}

/** The audit trail entry of a lesson change: company-wide, so no project (D46). */
export const lessonAuditRecord = ({ actorId, action, lessonId, before, after }: LessonAuditEntry): AuditRecord => ({
  action,
  entityType: 'lesson',
  entityId: lessonId,
  projectId: null,
  actorId,
  before,
  after,
});

const changedMeanwhile = () =>
  new LessonReviewError('This lesson has changed since you opened it. Read it again before you decide.');

/**
 * Every write to an existing lesson, in one transaction: read it as the actor may see it (else 404), check the domain
 * rule, write only if it is still what was read (else 409), audit.
 */
@Injectable()
export class LessonWriter {
  constructor(
    @Inject(LESSON_REPOSITORY) private readonly lessons: LessonRepository,
    @Inject(AUDIT_TRAIL) private readonly audit: AuditTrail,
    @Inject(UNIT_OF_WORK) private readonly unitOfWork: UnitOfWork,
  ) {}

  run(step: LessonStep, plan: (lesson: StoredLesson) => LessonPlan): Promise<Lesson> {
    return this.unitOfWork.run(async () => {
      const read = await this.allowed(step);
      const { write, audit } = plan(read);
      const saved = await this.lessons.save(read, write);
      if (saved === null) throw changedMeanwhile();
      await this.audit.record(lessonAuditRecord({ actorId: step.actor.id, lessonId: read.id, ...audit }));
      return viewLesson(saved, step.actor);
    });
  }

  /** The audit keeps the whole text, so a deleted lesson can be rebuilt. */
  remove(lessonId: string, actor: LessonActor): Promise<void> {
    return this.unitOfWork.run(async () => {
      const read = await this.allowed({ lessonId, actor, action: 'delete' });
      if (!(await this.lessons.remove(read))) throw changedMeanwhile();
      const before = { ...textOf(read), status: read.status };
      await this.audit.record(lessonAuditRecord({ actorId: actor.id, action: 'lesson.deleted', lessonId, before, after: null }));
    });
  }

  private async allowed({ lessonId, actor, action, expectedUpdatedAt }: LessonStep): Promise<StoredLesson> {
    const read = await this.lessons.find(lessonId, actor);
    if (read === null) throw new LessonNotFoundError(lessonId);
    assertLessonAction(action, reviewStateOf(read), actor);
    if (expectedUpdatedAt !== undefined && expectedUpdatedAt !== read.updatedAt) throw changedMeanwhile();
    return read;
  }
}
